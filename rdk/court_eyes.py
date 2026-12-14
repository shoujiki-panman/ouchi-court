"""Translate local ROS 2 pose and face messages into ephemeral court cues."""
import argparse
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import secrets
import threading
import time
from urllib.parse import urlsplit
if __package__:
    from .court_vision import Vision
else:
    from court_vision import Vision


class SerialOutput:
    """Linux USB serial, no additional Python packages on the board."""
    def __init__(self, path):
        import fcntl, os, termios, tty
        self.fd = os.open(path, os.O_WRONLY | os.O_NOCTTY | os.O_NONBLOCK)
        try:
            fcntl.flock(self.fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            tty.setraw(self.fd, termios.TCSANOW)
            settings = termios.tcgetattr(self.fd)
            settings[4:6] = [termios.B115200]*2
            termios.tcsetattr(self.fd, termios.TCSANOW, settings)
        except Exception:
            self.close()
            raise

    def write(self, data):
        import os
        if os.write(self.fd,data)!=len(data):
            raise OSError("short write")

    def close(self):
        import os
        os.close(self.fd)


class Gaze:
    """Only send enumerated targets to the optional, locally armed USB sketch."""
    def __init__(self, port=None, invert=False):
        self.port, self.invert = port, invert
        self.lock = threading.Lock()
        self.last = float("-inf")
        self.status = "usb" if port else "screen"

    def send(self, side, now):
        if not self.port:
            return
        with self.lock:
            if now-self.last < .15 or self.status == "fault":
                return
            self.last = now
            if self.invert:
                side = {"left":"right", "right":"left"}.get(side, side)
            try:
                self.port.write({"left": b"L\n", "center": b"C\n", "right": b"R\n"}[side])
            except OSError:
                self.status = "fault"


def handler(origin, key, vision, gaze):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *unused):
            pass

        def allowed(self):
            return self.path == "/eyes" and self.headers.get("Origin") == origin

        def respond(self, code, payload=None):
            body = json.dumps(payload).encode() if payload is not None else b""
            self.send_response(code)
            if self.allowed():
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Methods", "POST")
                self.send_header("Access-Control-Allow-Headers", "content-type,x-court-key")
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Access-Control-Max-Age", "300")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if body:
                self.wfile.write(body)

        def do_OPTIONS(self):
            self.respond(204 if self.allowed() else 403)

        def do_POST(self):
            if not self.allowed() or not hmac.compare_digest(
                    self.headers.get("X-Court-Key", "").encode(), key.encode()):
                return self.respond(403)
            try:
                n = int(self.headers.get("Content-Length", "0"))
                if not 1 <= n <= 64:
                    return self.respond(400)
                data = json.loads(self.rfile.read(n))
                side = data["look"]
                face = data.get("face")
                if (set(data) - {"look","face"} or side not in ("center", "left", "right")
                        or ("face" in data and face not in ("smile", "wow"))):
                    return self.respond(400)
            except (KeyError, TypeError, ValueError):
                return self.respond(400)
            snapshot = vision.snapshot()
            if not snapshot["fresh"]["face"] or all(v == "unknown" for v in snapshot["mouths"]):
                seat={"left":0,"right":1}.get(side)
                if seat is None or not snapshot["fresh"]["body"] or not snapshot["hands"][seat]:
                    side = "center"
            supports_faces = getattr(gaze, "expressions", False)
            if supports_faces:
                gaze.send(side, time.monotonic(), face)
            else:
                gaze.send(side, time.monotonic())
            self.respond(200, dict(snapshot, output=gaze.status, expressions=supports_faces))
    return Handler


def main(wifi=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="http://localhost:8787")
    parser.add_argument("--flip", action="store_true", help="plaintiff is on camera right")
    parser.add_argument("--usb", help="serial port of K151 running CourtGaze only")
    parser.add_argument("--invert", action="store_true", help="reverse the physical gaze")
    args = parser.parse_args()
    origin = args.origin.rstrip("/")
    url = urlsplit(origin)
    if not url.hostname or url.username or url.path or url.query or url.fragment or not (
        url.scheme == "https" or (url.scheme == "http" and url.hostname in ("localhost","127.0.0.1"))
    ):
        parser.error("Specify one HTTPS or local development origin")
    import rclpy
    from ai_msgs.msg import PerceptionTargets
    from rclpy.qos import QoSProfile, ReliabilityPolicy
    port = None
    if args.usb:
        import termios
        try:
            port = SerialOutput(args.usb)
        except (OSError,termios.error) as error:
            print("CourtGaze 接続失敗", error, flush=True)
    vision = Vision(flip=args.flip)
    gaze = wifi or Gaze(port, args.invert)
    if args.usb and not port:
        gaze.status = "fault"
    rclpy.init(args=[])
    node = rclpy.create_node("court_eyes")
    key = secrets.token_urlsafe(24)
    qos = QoSProfile(depth=1, reliability=ReliabilityPolicy.BEST_EFFORT)
    previous = {"body":0, "face":0}
    def receive(kind, msg):
        stamp = msg.header.stamp.sec + msg.header.stamp.nanosec/1e9
        if stamp and stamp==previous[kind]:
            return
        previous[kind] = stamp
        vision.update(kind, msg)
    for kind, topic in (("body","/hobot_mono2d_body_detection"), ("face","/hobot_face_landmarks_detection")):
        node.create_subscription(PerceptionTargets, topic, lambda m, k=kind: receive(k,m), qos)
    counters = dict(vision.count)
    start = time.monotonic()
    def report():
        nonlocal start
        now = time.monotonic()
        rates = {k:round((n-counters[k])/(now-start),1) for k,n in vision.count.items()}
        counters.update(vision.count)
        start = now
        print("ROS message Hz", rates, "output", gaze.status, flush=True)
    node.create_timer(5., report)
    try:
        with ThreadingHTTPServer(("127.0.0.1",8765), handler(origin,key,vision,gaze)) as server:
            print(f"Private PC link: {origin}/#court-eyes={key}", flush=True)
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:
                rclpy.spin(node)
            except KeyboardInterrupt:
                pass
            finally:
                server.shutdown()
    finally:
        if port:
            port.close()
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == "__main__":
    main()
