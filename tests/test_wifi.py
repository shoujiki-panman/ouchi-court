import unittest, time, hmac, socket
from unittest.mock import patch
from rdk.wifi_gaze import WifiGaze

class Wifi(unittest.TestCase):
    def test_handshake(self):
        key='1020304050607080'
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as peer:
            peer.bind(('127.0.0.1',0))
            peer.settimeout(.5)
            with patch.object(socket.socket,'connect',lambda *_:None):
                g=WifiGaze('192.168.1.2',key)
            self.addCleanup(g.close)
            g.sock.connect(peer.getsockname())
            t=time.monotonic()
            for i,(cmd,c,status) in enumerate([('left',b'L','wifi-wait'),('center',b'C','wifi-ready'),('right',b'R','wifi-on')]):
                g.send(cmd,t+.2*i)
                pkt,source=peer.recvfrom(100)
                sign=lambda p:hmac.digest(bytes.fromhex(key),p,'sha256')[:16]
                self.assertEqual(pkt[8:9],c)
                self.assertEqual(pkt[9:],sign(pkt[:9]))
                ack=pkt[:8]+bytes([max(0,i-1)])
                peer.sendto(ack+(sign(ack) if i else bytes(16)),source)
                g.send(cmd,t+.2*i+.05)
                self.assertEqual(g.status,status)
            with patch('time.monotonic',return_value=t+3):
                self.assertEqual(g.status,'wifi-wait')
