// The camera is a hint, never a reason to hand the floor to the other seat.
// No network request unless the user opened the private pairing link.
export function takePairing(location, history) {
  const key = new URLSearchParams(location.hash.slice(1)).get("court-eyes");
  if (key === null) return "";
  history.replaceState(history.state, "", location.pathname + location.search);
  return /^[A-Za-z0-9_-]{32}$/.test(key) ? key : "";
}

export class Floor {
  constructor() {
    this.lastHand = [0,0];
    this.objectionAt = -Infinity;
    this.reset();
  }
  reset() {
    this.side = -1;
    this.voiceAt = this.contactAt = this.replyAt = this.interruptAt = -Infinity;
    this.replying = false;
    this.drop = false;
    this.waiting = false;
    this.queued = null;
    this.frame = null;
    this.previousMove = -1;
    this.seenMove = -Infinity;
    this.voiceTicks = 0;
    this.coolUntil = -Infinity;
    this.interruptedSide = -1;
  }
  level(level, now, playing) {
    // Echo and a single loud click must not move the head.
    this.voiceTicks = !playing && level >= (this.threshold ?? .03) ? this.voiceTicks+1 : 0;
    if (this.voiceTicks >= 2) {
      this.voiceAt = now;
      // Ignore the judge's own short sound effect before accepting a new voice.
      if (this.waiting && now-this.interruptAt > 600) this.waiting = false;
    }
  }
  heard(now) {
    this.voiceAt = now;
    this.waiting = false;
  }
  response(now) {
    if (!this.replying) this.replyAt = now;
    this.replying = true;
  }
  endResponse() {
    this.replying = this.drop = false;
  }
  objection(now) {
    if (now-this.objectionAt < 1600) return false;
    this.objectionAt = now;
    return true;
  }
  sample(data, now, playing) {
    const events = [];
    const mouths = data?.fresh?.face ? data.mouths : ["unknown","unknown"];
    const hands = data?.fresh?.body ? data.hands : [0,0];
    const moving = [0,1].filter(i => ["moving","open"].includes(mouths[i]));
    const only = moving.length === 1 ? moving[0] : -1;
    const raised = [0,1].filter(i => {
      if (!Number.isSafeInteger(hands[i]) || hands[i] <= this.lastHand[i]) return false;
      this.lastHand[i] = hands[i];
      return true;
    });
    const isMC = this.replying || playing;
    // Require two fresh, consistent visual samples plus recent microphone activity.
    const freshFrame = data?.frame == null || data.frame !== this.frame;
    if (freshFrame && only >= 0 && only === this.previousMove && now-this.seenMove < 290 &&
        now-this.voiceAt < 430 && !isMC && !this.waiting) {
      this.side = only;
      this.contactAt = now;
    }
    if(freshFrame){this.previousMove=only;this.seenMove=now;this.frame=data?.frame}
    
    if (raised.length && !this.waiting && !this.drop && this.objection(now)) {
      // Both raised: invite the other seat first, leave the second in the MC's cue.
      const seat = raised.length === 2 && this.side >= 0 ? 1-this.side : raised[0];
      events.push({type:"hand",seat});
      this.queued = {type:"invite",seat,both:raised.length === 2};
      this.coolUntil = now+1700;
    }
    // A hand produces the effect immediately. Don't force a new voice turn on top of a child.
    if (this.queued && !isMC && now-this.voiceAt > 650 && !this.waiting) {
      events.push(this.queued);
      this.queued = null;
    }
    if (this.holdEnabled !== false && this.side >= 0 && only === this.side && mouths[only] === "open" &&
        isMC && now-this.replyAt <= 2300 && now-this.contactAt < 4700 &&
        now >= this.coolUntil && !this.waiting && !this.drop) {
      this.interruptedSide = this.side;
      this.interruptAt = now;
      this.waiting = true;
      this.coolUntil = now+5000;
      // turnComplete can precede local speaker drain. Only mute an unfinished stream.
      this.drop = this.replying;
      events.push({type:"hold",seat:this.side});
    }
    if (this.drop && now-this.interruptAt > 2300) this.endResponse();
    if (this.waiting && now-this.interruptAt > 2500) {
      this.waiting = false;
      if (now-this.voiceAt > 950) events.push({type:"prompt",seat:this.interruptedSide});
    }
    if (now-this.contactAt > 4800 || mouths[this.side] === "unknown") this.side = -1;
    return {events,look:moving.length>1?-1:this.side};
  }
}

export const DIRECTIONS = ["left","right"];
export function connectEyes(key, update) {
  let stopped = false, timer, controller;
  async function poll(look="center") {
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 430);
    let data = null;
    try {
      const response = await fetch("http://127.0.0.1:8765/eyes", {
        method:"POST", cache:"no-store", credentials:"omit", redirect:"error",
        headers:{"content-type":"application/json","x-court-key":key},
        body:JSON.stringify({look}), signal:controller.signal,
      });
      if (response.ok) {
        const value = await response.json();
        if (Array.isArray(value?.mouths) && value.mouths.length === 2 &&
            Array.isArray(value.hands) && value.hands.length === 2 && value.fresh) data = value;
      }
    } catch {} finally { clearTimeout(timeout); }
    if (stopped) return;
    const next = update(data);
    timer = setTimeout(() => poll(next),data ? 75 : 700);
  }
  poll();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
