// Conversation state belongs to this client. A Live turn or a camera event
// can suggest a check, but only the participant can accept their summary.
export const seats = ["ひとり目", "ふたり目"];
export function cameraCue({ seats: hints, fresh }, seat) {
  if (!fresh || !Array.isArray(hints)) return "unknown";
  if (hints[1-seat] === "moving") return "overlap";
  return ["moving", "still"].includes(hints[seat]) ? hints[seat] : "unknown";
}

export class Pace {
  baseline = [];
  levels = [];
  words = [];
  level(value, now) {
    // Input is the existing 100 ms RMS proxy. Learn each seat separately.
    if (this.baseline.length < 25) {
      if (value > .06) this.baseline.push(value);
      return false;
    }
    const normal = [...this.baseline].sort((a,b) => a-b)[12];
    this.levels.push([now, value > Math.max(.28, normal * 1.9)]);
    this.levels = this.levels.filter(([at]) => now-at < 2700);
    return this.levels.filter(([,high]) => high).length >= 20;
  }
  text(text, now) {
    // Require two occupied windows. One large transcription packet isn't speed.
    this.words.push([now, text.replace(/[\s、。！？]/gu, "").length]);
    this.words = this.words.filter(([at]) => now-at < 6000);
    return [0,3000].every(offset => {
      const points = this.words.filter(([at]) => now-at >= offset && now-at < offset+3000);
      return points.length >= 3 && points.at(-1)[0]-points[0][0] >= 1200 &&
        points.reduce((n, [,count]) => n+count, 0) >= 26;
    });
  }
}

export class Conversation {
  seat = 0;
  phase = "listen";
  draft = "";
  summary = "";
  feelings = [];
  action = "";
  consent = 0;
  revision = 0;
  paused = false;
  cue = "unknown";
  asked = false;
  moving = false;
  stillSince = null;
  lastVoice = 0;
  pace = new Pace();

  activity(now) {
    this.lastVoice = now;
    this.stillSince = null;
    if (this.phase === "check") this.phase = "listen";
    if (this.phase === "summarizing") {
      ++this.revision;
      this.phase = "listen";
    }
  }
  camera(input, now) {
    this.cue = cameraCue(input, this.seat);
    if (this.paused || !["listen","check"].includes(this.phase)) return;
    if (this.cue === "moving") {
      this.moving = true;
      this.activity(now);
    } else if (this.cue !== "still") {
      this.stillSince = null;
      if (this.phase === "check") this.phase = "listen";
    } else {
      this.stillSince ??= now;
      if (!this.asked && this.moving && now - this.stillSince >= 2400 &&
          now - this.lastVoice >= 2600 && /[。！？!?]$/.test(this.draft.trim()) &&
          !/(けど|から|えっと|その|あの|それで|途中|まだ)[。！？!?]$/.test(this.draft.trim())) {
        this.asked = true;
        this.phase = "check";
      }
    }
  }
  edit(text, now) {
    if (this.paused || !["listen","check","summarizing","review"].includes(this.phase)) return;
    this.activity(now);
    this.revision++;
    this.phase = "listen";
    this.summary = "";
    this.draft = text.slice(0,1200);
    this.asked = false;
  }
  pause() {
    if (this.phase === "done") return;
    this.paused = true;
    this.pace = new Pace();
    this.stillSince = null;
  }
  async finish(request) {
    if (this.paused || !this.draft.trim() || !["listen","check"].includes(this.phase)) return;
    const rev = ++this.revision;
    this.phase = "summarizing";
    let result;
    try { result = await request({ mode:"listen", statement:this.draft.trim() }); } catch {}
    if (rev !== this.revision) return;
    this.summary = result?.feeling || "";
    this.phase = "review";
  }
  async accept(request) {
    if (this.paused || this.phase !== "review" || !this.summary.trim()) return;
    this.feelings[this.seat] = this.summary.trim();
    this.draft = this.summary = "";
    if (this.seat === 0) {
      this.seat = 1;
      this.phase = "listen";
      this.asked = this.moving = false;
      this.stillSince = null;
      this.cue = "unknown";
      this.pace = new Pace();
      return;
    }
    this.phase = "proposing";
    const rev = ++this.revision;
    let result;
    try { result = await request({ mode:"listen", feelings:[...this.feelings] }); } catch {}
    if (rev !== this.revision) return;
    this.action = result?.action || "";
    this.phase = "offer";
  }
  changeAction(text) {
    if (this.paused || this.phase !== "offer") return;
    this.action = text;
    this.consent = 0;
  }
  agree(seat) {
    if (this.paused || this.phase !== "offer" || seat !== this.consent ||
        !this.action.trim() || /[。！？!?\n].+/.test(this.action.trim())) return;
    if (++this.consent === 2) this.phase = "done";
  }
}

export function connectBoard(key, receive) {
  if (!key) return () => {};
  let closed = false, timer, controller;
  async function poll(gesture = "idle") {
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 800);
    let input = {fresh:false};
    try {
      const response = await fetch("http://127.0.0.1:8765/listen", {
        method:"POST", cache:"no-store", credentials:"omit", redirect:"error",
        headers:{"content-type":"application/json","x-court-key":key},
        body:JSON.stringify({gesture}), signal:controller.signal,
      });
      if (response.ok) input = await response.json();
    } catch {} finally { clearTimeout(timeout); }
    if (closed) return;
    const next = receive(input);
    timer = setTimeout(() => poll(next), input.fresh ? 180 : 1100);
  }
  poll();
  return () => { closed = true; clearTimeout(timer); controller?.abort(); };
}
