import unittest
from types import SimpleNamespace as NS
from rdk.court_vision import Vision

class Arms(unittest.TestCase):
    def setUp(self):
        self.v=Vision()
        self.frame=0

    def frames(self, n, gesture):
        for _ in range(n):
            pts=[NS(x=150,y=100) for _ in range(17)]
            pts[5:11]=[NS(x=x,y=y) for x,y in [(100,180),(200,180),(75,160),(225,220),(65,60),(240,270)]]
            if gesture=="down":pts[9].y=270
            if gesture=="head":pts[9].x=150+self.frame%8
            if gesture=="other":
                pts[9].y=280
                pts[10].y=50
            t=self.frame/10
            self.frame+=1
            g=NS(type="body_kps",point=pts)
            self.v.update("body",NS(targets=[NS(points=[g])]),t)
        return self.v.snapshot(t)["hands"][0]

    def test_deliberate_raise(self):
        self.assertEqual(self.frames(15,"raised"),0)
        self.frames(7,"down")
        self.assertEqual(self.frames(6,"raised"),0)
        self.assertEqual(self.frames(6,"other"),0)
        self.frames(7,"down")
        self.assertEqual(self.frames(12,"raised"),1)
        self.assertEqual(self.frames(20,"raised"),0)
        self.frames(7,"down")
        self.assertEqual(self.frames(12,"raised"),2)

    def test_face_motion(self):
        self.frames(7,"down")
        self.assertEqual(self.frames(24,"head"),0)
        self.assertFalse(self.v.snapshot(6)["fresh"]["body"])
