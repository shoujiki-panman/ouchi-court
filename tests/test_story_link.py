import hashlib
import hmac
import http.client
import json
import socket
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch
from rdk.court_eyes import CueRelay, handler
from rdk.wifi_gaze import WifiGaze


class StoryLink(unittest.TestCase):
    def test_robot_display_packets_require_a_recent_signed_armed_ack(self):
        code = "1020304050607080"
        def sign(data):
            return hmac.new(bytes.fromhex(code), data, hashlib.sha256).digest()[:16]

        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as robot:
            robot.bind(("127.0.0.1", 0))
            robot.settimeout(.15)
            with patch.object(socket.socket, "connect", lambda *_: None):
                sender = WifiGaze("192.168.1.22", code)
            self.addCleanup(sender.close)
            sender.sock.connect(robot.getsockname())
            now = time.monotonic()
            sender.send("center", now, "wow")
            msg, host = robot.recvfrom(100)
            self.assertEqual(msg[8:9], b"C")
            with self.assertRaises(socket.timeout):
                robot.recvfrom(100)
            for i, (face, mark) in enumerate([("wow", b"W"), ("smile", b"S")], 1):
                ack = msg[:8] + bytes([1])
                robot.sendto(ack + sign(ack), host)
                sender.send("right", now+i*.21, face)
                msg, _ = robot.recvfrom(100)
                display, _ = robot.recvfrom(100)
                self.assertEqual(msg[8:9], b"R")
                self.assertEqual(display[:9], msg[:8] + mark)
                self.assertEqual(display[9:], sign(display[:9]))
            sender.send("center", now+2, "wow")
            self.assertEqual(robot.recvfrom(100)[0][8:9], b"C")
            with self.assertRaises(socket.timeout):
                robot.recvfrom(100)

    def test_only_valid_requests_pass_and_missing_camera_keeps_gaze_centered(self):
        calls, moves = [], []
        class FakeRobot:
            status = "wifi-on"
            expressions = True
            def send(self, side, now, face):
                calls.append((side, face))

        class Camera:
            hands = [0, 0]
            def snapshot(self):
                return dict(fresh=dict(face=False,body=True),hands=self.hands,mouths=["unknown"]*2)
        camera = Camera()
        origin = "http://127.0.0.1:8899"
        with ThreadingHTTPServer(("127.0.0.1", 0), handler(origin,"abc",camera,FakeRobot(),CueRelay(moves.append))) as server:
            thread = threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            def post(body, key="abc"):
                conn = http.client.HTTPConnection(*server.server_address,timeout=2)
                try:
                    conn.request("POST","/eyes",json.dumps(body),{"Origin":origin,"x-court-key":key})
                    res = conn.getresponse()
                    return res.status,res.read()
                finally:
                    conn.close()
            try:
                self.assertEqual(post({"look":"left"},"wrong")[0],403)
                self.assertEqual(post({"look":"right","face":"jump"})[0],400)
                self.assertEqual(post({"look":"left","face":"wow","arm":True})[0],400)
                self.assertEqual(calls,[])
                self.assertTrue(json.loads(post({"look":"left","face":"wow"})[1])["expressions"])
                camera.hands[1]=3
                self.assertEqual(post({"look":"right","face":"smile"})[0],200)
                self.assertEqual(post({"look":"center"})[0],200)
                self.assertEqual(calls,[("center","wow"),("right","smile"),("center",None)])
                # Game cues: turned toward whoever the game names, each passed on once.
                for bad in ({"cue":"jump","n":1},{"cue":"order"},{"n":1},{"cue":"order","n":True},{"cue":"order","n":0}):
                    self.assertEqual(post({"look":"left",**bad})[0],400)
                self.assertTrue(json.loads(post({"look":"left","cue":"order","n":1})[1])["cues"])
                post({"look":"left","cue":"order","n":1})
                post({"look":"right","cue":"hurry","n":2})
                self.assertEqual(moves,["order","hurry"])
                self.assertEqual(calls[-3:],[("left",None),("left",None),("right",None)])
                # Displays reach only a robot that can draw them, and the game may name the side itself.
                self.assertFalse(json.loads(post({"look":"left","show":"n5-0","led":True})[1])["shows"])
                self.assertEqual(calls[-1],("left",None))
                for bad in ("n5","n0-0","n16-1","n5-3","s1","s1000-1","r12-0","r6","w3","x","n5-0\n",5):
                    self.assertEqual(post({"look":"left","show":bad})[0],400)
                self.assertEqual(post({"look":"left","led":1})[0],400)
            finally:
                server.shutdown()
                thread.join()

    def test_meter_uses_only_qualified_frames_and_expires(self):
        from rdk.court_vision import Hand
        h=Hand()
        for i in range(12):
            h.feed({5:1},i/10)
        self.assertEqual(h.progress(1.2),0)
        for i in range(12,19):
            h.feed({5:-1},i/10)
        for i in range(19,25):
            h.feed({5:1},i/10)
        self.assertIn(h.progress(2.4),[55,56])
        self.assertEqual(h.progress(2.6),h.progress(2.4))
        self.assertEqual(h.progress(2.8),0)
