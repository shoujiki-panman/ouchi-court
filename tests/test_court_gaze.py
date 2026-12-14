import os, select, unittest
from types import SimpleNamespace as NS
from rdk.court_eyes import SerialOutput, Gaze
from rdk.court_vision import Vision

class Cues(unittest.TestCase):
    def test_usb(self):
        master,slave=os.openpty()
        port=SerialOutput(os.ttyname(slave))
        try:
            g=Gaze(port)
            for i,d in enumerate(('left','center','right')):
                g.send(d,i)
                self.assertTrue(select.select([master],[],[],.5)[0])
                self.assertEqual(os.read(master,10),[b'L\n',b'C\n',b'R\n'][i])
        finally:
            port.close()
            os.close(master)
            os.close(slave)

    def face(self,x,track,delta):
        points=[NS(x=x+50,y=30)]*100
        for sign in [-1,0,1]:
            for y in [73,75]:
                points.append(NS(x=x+50+sign*(13+delta),y=y-abs(sign)*delta))
        roi=NS(type="face",rect=NS(x_offset=x,y_offset=0,width=100,height=100))
        return NS(track_id=track,points=[NS(type="face_kps",point=points)],rois=[roi])

    def test_lift(self):
        v=Vision()
        for i in range(4):
            v.update("face", NS(targets=[self.face(50,1,4 if i else 0),self.face(600,2,0)]),i/10)
            s=v.snapshot(i/10)
            self.assertEqual(s["lift"],[i==3,False])
            self.assertEqual(s["tracks"],["1","2"])
        self.assertEqual(v.snapshot(1)["lift"],[False,False])
        v.update("face", NS(targets=[self.face(50,1,0),self.face(600,1,0)]),2)
        self.assertEqual(v.snapshot(2)["tracks"],[None,None])
