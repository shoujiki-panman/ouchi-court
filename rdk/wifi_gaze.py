"""Signed one-way gaze commands with signed robot acknowledgements."""
import hmac
import ipaddress
import re
import socket
import struct
import threading
import time

SHOWS=re.compile(r"n(?:[1-9]|1[0-5])-[012]|s\d{1,3}-\d{1,3}|r(?:\d|1[01])-[012]|w[012]|[qit]")

def show_packet(show):
    """n5-0=count for the plaintiff, s80-50=points, r6-1=roulette stopping at 6, w0=winner, q=quiet, i=judge, t=talking."""
    if not SHOWS.fullmatch(show):
        raise ValueError(show)
    a,_,b=show[1:].partition("-")
    return struct.pack(">ccHH",b"D",show[:1].encode(),int(a or 0),int(b or 0))

class WifiGaze:
    expressions=True
    shows=True

    def __init__(self, address, code):
        ip=ipaddress.IPv4Address(address)
        if not any(ip in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')):
            raise ValueError('Use the local IP displayed on CourtGaze')
        self.key=bytes.fromhex(code)
        if len(self.key)!=8:
            raise ValueError('CourtGaze code must be 16 hex digits')
        self.sock=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
        self.sock.connect((str(ip),48765))
        self.sock.setblocking(False)
        self.lock=threading.Lock()
        self.last=self.ack=float('-inf')
        self.seq=0
        self.armed=False

    @property
    def status(self):
        if time.monotonic()-self.ack>1.2:
            return 'wifi-wait'
        return 'wifi-on' if self.armed else 'wifi-ready'

    def sign(self,payload):
        return hmac.digest(self.key,payload,'sha256')[:16]

    def send(self,side,now,face=None,show=None):
        with self.lock:
            try:
                for _ in range(8):
                    packet=self.sock.recv(64)
                    if len(packet)!=25 or packet[8] not in (0,1):
                        continue
                    if not hmac.compare_digest(self.sign(packet[:9]),packet[9:]):
                        continue
                    seq=int.from_bytes(packet[:8],'big')
                    if self.seq==seq and now-self.last<.65:
                        self.armed=bool(packet[8])
                        self.ack=now
            except OSError:
                pass
            if now-self.last<.15:
                return
            self.seq=max(self.seq+1,time.time_ns()//1000000)
            self.last=now
            msg=struct.pack('>Qc',self.seq,{'left':b'L','right':b'R','center':b'C'}[side])
            try:
                self.sock.send(msg+self.sign(msg))
                # An optional display packet is tied to this heartbeat. It cannot move
                # the head or prolong arming. Legacy firmware ignores the second tag.
                if face in ("smile","wow") and self.armed and now-self.ack<1.2:
                    display=msg[:8]+(b"S" if face=="smile" else b"W")
                    self.sock.send(display+self.sign(display))
                if show and self.armed and now-self.ack<1.2:
                    display=msg[:8]+show_packet(show)
                    self.sock.send(display+self.sign(display))
            except OSError:
                pass

    def close(self):
        self.sock.close()
