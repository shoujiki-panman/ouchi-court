"""Two seats, no identity tracking. Inputs are ROS 2 ai_msgs landmark arrays."""
from collections import deque
import math
import statistics
import time
from threading import Lock


def arm_offsets(group):
    p = group.point
    def reliable(i):
        return (i < len(p) and math.isfinite(p[i].x) and math.isfinite(p[i].y)
                and min(p[i].x, p[i].y) > 0)
    if not all(reliable(i) for i in (5,6)):
        return {}
    span=abs(p[5].x-p[6].x)
    if span<35:
        return {}
    arms={}
    for i in (5,6):
        if not reliable(i+4):
            continue
        dy=p[i].y-p[i+4].y
        if dy < -.14*span:
            arms[i]=-1
        elif (reliable(i+2) and dy>.55*span
              and p[i+2].y-p[i+4].y>.32*span
              and abs(p[i+4].x-(p[5].x+p[6].x)/2)>.32*span):
            arms[i]=1
    return arms


def lip_change(previous, points):
    """Compare the same central lower-face landmarks across frames, normalized to face size.
    A change in vertical spread rejects uniform translation. No fixed 106-point ordering.
    """
    if previous is None or len(points) != 106 or len(previous) != 106:
        return None
    ids = [i for i, (x, y) in enumerate(previous) if .31 < x < .69 and .60 < y < .89]
    if len(ids) < 5:
        return None
    shift = [points[i][1]-previous[i][1] for i in ids]
    if max(map(abs, shift)) > .16:
        return None
    def spread(data):
        return statistics.pstdev(data[i][1] for i in ids)
    return spread(points) - spread(previous)


class Mouth:
    def __init__(self):
        self.history = deque()
        self.moving_until = self.open_until = self.quiet_since = None
        self.track = None
        self.reference = None
        self.streak = 0

    def expression(self, pts):
        # Compare both outer mouth regions with their own initial vertical
        # offset from the centre. No absolute emotion or identity labels.
        if self.reference is None:
            groups = [[i for i,(x,y) in enumerate(pts) if lo<x<hi and .63<y<.86]
                      for lo,hi in ((.25,.43),(.46,.54),(.57,.75))]
            if min(map(len,groups)) < 2:
                return
            self.reference = (groups,pts)
        groups,base = self.reference
        def shift(ids,axis):
            return statistics.median(pts[i][axis]-base[i][axis] for i in ids)
        center = shift(groups[1],1)
        lifted = all(.018 < center-shift(ids,1) < .11 and
                     .009 < sign*(shift(ids,0)-shift(groups[1],0)) < .10
                     for sign,ids in [(-1,groups[0]),(1,groups[2])])
        self.streak = self.streak+1 if lifted else 0

    def feed(self, item, now):
        if item is None:
            self.__init__()
            return
        track, pts = item
        if self.track != track or (self.history and now-self.history[-1][0] > .25):
            self.__init__()
        self.track = track
        self.expression(pts)
        while self.history and now-self.history[0][0] > .21:
            self.history.popleft()
        old = self.history[0][1] if self.history else None
        self.history.append((now, pts))
        delta = lip_change(old, pts)
        if len(self.history)>2:
            recent=lip_change(self.history[-2][1],pts)
            if recent is not None and delta is not None and abs(recent)>abs(delta):delta=recent
        if delta is None:
            self.quiet_since = self.open_until = self.moving_until = None
            return
        if abs(delta) >= .010:
            if delta > 0 and self.quiet_since is not None and now-self.quiet_since >= .45:
                self.open_until = now+.23
            self.moving_until = now+.18
            self.quiet_since = None
        elif self.quiet_since is None:
            self.quiet_since = now

    def read(self, now):
        if not self.history or now-self.history[-1][0] > .32:
            return "unknown"
        if self.open_until and now < self.open_until:
            return "open"
        if self.moving_until and now < self.moving_until:
            return "moving"
        return "still" if self.quiet_since is not None else "unknown"


class Hand:
    def __init__(self):
        self.last = self.fired = None
        self.down = {}
        self.armed = set()
        self.high = {}
        self.up = None
        self.seq = 0

    def feed(self, arms, now):
        arms = arms or {}
        if self.last is None or now-self.last>.4:
            self.down.clear()
            self.armed.clear()
            self.high.clear()
        self.last=now
        self.up = any(v>0 for v in arms.values()) if arms else None
        for i in (5,6):
            value=arms.get(i)
            if value==-1:
                self.down.setdefault(i, now)
                if now-self.down[i]>=.4:
                    self.armed.add(i)
            else:
                self.down.pop(i,None)
            if value!=1 or i not in self.armed:
                self.high.pop(i,None)
                continue
            self.high.setdefault(i,now)
            if now-self.high[i]>=.9:
                self.seq+=1
                self.fired=now
                self.armed.clear()
                self.high.clear()
                self.down.clear()
                break

    def progress(self, now):
        # Use frame timestamps, not wall time. A stalled capture must not fill the meter.
        if not self.high or self.last is None or now-self.last > .32:
            return 0
        return min(100, max(0, int((self.last-min(self.high.values()))/.9*100)))

    def read(self, now):
        return self.seq if self.fired is not None and now-self.fired<1.25 else 0


class Vision:
    def __init__(self, width=960, flip=False):
        self.width, self.flip = width, flip
        self.mouths = [Mouth(), Mouth()]
        self.hands = [Hand(), Hand()]
        self.lock = Lock()
        self.last = {"body": None, "face": None}
        self.seat = {}
        self.faces = 0
        self.count = {"body": 0, "face": 0}

    def update(self, kind, msg, now=None):
        now = time.monotonic() if now is None else now
        seats = [[], []]
        for target in msg.targets:
            groups = [g for g in target.points if g.type == kind+"_kps"]
            if len(groups) != 1:
                continue
            g = groups[0]
            if kind == "body":
                value = arm_offsets(g)
                if not value:
                    continue
                x = (g.point[5].x+g.point[6].x)/2
            else:
                rects = [r.rect for r in target.rois if r.type == "face"]
                if len(rects) != 1 or len(g.point) != 106:
                    continue
                r = rects[0]
                if min(r.width, r.height) < 48:
                    continue
                x = r.x_offset + r.width/2
                pts = [((p.x-r.x_offset)/r.width, (p.y-r.y_offset)/r.height) for p in g.point]
                if any(not math.isfinite(a+b) for a,b in pts):
                    continue
                value = (target.track_id, pts)
            if not 0 < x < self.width:
                continue
            side=int(x > self.width/2)
            if abs(x/self.width-.5)<.035:
                side=self.seat.get(kind,0)
            seats[side ^ int(self.flip)].append(value)
        if sum(map(len,seats))==1:
            self.seat[kind]=int(bool(seats[1])) ^ int(self.flip)
        with self.lock:
            if kind=="face":
                self.faces=sum(map(len,seats))
            self.last[kind] = now
            self.count[kind] += 1
            trackers = self.hands if kind == "body" else self.mouths
            for tracker, values in zip(trackers, seats):
                tracker.feed(values[0] if len(values)==1 else None, now)

    def snapshot(self, now=None):
        now = time.monotonic() if now is None else now
        with self.lock:
            seen=[bool(m.history and now-m.history[-1][0]<=.32) for m in self.mouths]
            tracks=[str(m.track) if ok and m.track and m.track>0 else None for m,ok in zip(self.mouths,seen)]
            if tracks[0]==tracks[1]:
                tracks=[None,None]
            count=self.faces if self.last["face"] is not None and now-self.last["face"]<=.32 else 0
            return {"faces":count, "tracks":tracks,
                    "lift":[ok and m.streak>=3 for m,ok in zip(self.mouths,seen)],
                    "frame":self.count["face"],"mouths": [m.read(now) for m in self.mouths],
                    "hold":[h.progress(now) for h in self.hands],
                    "arms":[h.up for h in self.hands], "hands": [h.read(now) for h in self.hands],
                    "fresh": {k: t is not None and now-t < .65 for k,t in self.last.items()}}
