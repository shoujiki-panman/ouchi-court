import unittest
from types import SimpleNamespace as NS
from rdk.court_vision import Vision

class Arms(unittest.TestCase):
    def test_raise_hold_and_rearm(self):
        v=Vision()
        for i,up in enumerate([1,1,1,1,0,0,0,0,1,1,1]):
            pts=[NS(x=150,y=180) for _ in range(17)]
            pts[9].y=90 if up else 260
            g=NS(type='body_kps',point=pts,confidence=[0]*17)
            v.update('body',NS(targets=[NS(points=[g])]),i/10)
            self.assertEqual(v.snapshot(i/10)['hands'],[0 if i<2 else 1 if i<10 else 2,0])
        self.assertFalse(v.snapshot(3)['fresh']['body'])
        self.assertEqual(v.snapshot(3)['hands'],[0,0])
