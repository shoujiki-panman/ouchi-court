"""Talk to the real CourtWifi sketch, built for this computer by tests/firmware/run.sh."""
import os, socket, subprocess, time, unittest
from unittest.mock import patch
from rdk.wifi_gaze import WifiGaze, show_packet

KEY = "1020304050607080"

@unittest.skipUnless(os.environ.get("COURT_ROBOT"), "run tests/firmware/run.sh")
class Firmware(unittest.TestCase):
    def setUp(self):
        self.robot = subprocess.Popen([os.environ["COURT_ROBOT"]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
        self.addCleanup(self.robot.communicate)
        port = int(self.robot.stdout.readline().split()[1])
        with patch.object(socket.socket, "connect", lambda *_: None):
            self.gaze = WifiGaze("192.168.1.22", KEY)
        self.addCleanup(self.gaze.close)
        self.gaze.sock.connect(("127.0.0.1", port))

    def state(self):
        self.robot.stdin.write("state\n")
        return dict(x.split("=") for x in self.robot.stdout.readline().split())

    def send(self, side, show=None, seconds=.5):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            self.gaze.send(side, time.monotonic(), None, show)
            time.sleep(.04)

    def arm(self):
        self.send("center")
        self.robot.stdin.write("touch\n")
        self.send("center")
        self.assertEqual(self.state()["armed"], "1")

    def test_nothing_moves_or_shows_until_the_head_is_touched(self):
        self.send("left", "n5-0")
        s = self.state()
        self.assertEqual((s["armed"], s["kind"], s["x"], s["torque"]), ("0", "-", "0", "0"))

    def test_every_display_arrives_and_expires(self):
        self.arm()
        for show, want in {"n5-1": "n51", "n15-2": "n152", "s80-50": "s8050", "s990-120": "s990120", "r11-1": "r111", "w2": "w20", "q": "q00", "i": "i00", "t": "t00"}.items():
            self.send("left", show, .4)
            s = self.state()
            self.assertEqual(s["kind"] + s["a"] + s["b"], want)
        self.assertEqual(s["x"], "160")
        self.send("right", None, .9)
        s = self.state()
        self.assertEqual((s["kind"], s["x"], s["armed"]), ("-", "-160", "1"))

    def test_a_display_alone_cannot_keep_the_robot_moving(self):
        self.arm()
        seq = self.gaze.seq
        for i in range(30):
            msg = (seq + (i % 2)).to_bytes(8, "big") + show_packet("n3-0")
            self.gaze.sock.send(msg + self.gaze.sign(msg))
            time.sleep(.05)
        self.assertEqual((self.state()["armed"], self.state()["torque"]), ("0", "0"))

    def test_unsigned_displays_are_ignored(self):
        self.arm()
        self.send("center", None, .2)
        msg = self.gaze.seq.to_bytes(8, "big") + show_packet("q")
        self.gaze.sock.send(msg + bytes(16))
        time.sleep(.05)
        self.assertEqual(self.state()["kind"], "-")
