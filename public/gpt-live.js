// GPT-Live（WebRTC）を、live.js の Live と同じ使い方で使えるようにする部品。
// Gemini との違いを、ここで吸収する:
//  - 声は音声トラックで届く（base64 では来ない）。speaker につないで、口の動き・BGM の上げ下げは今までどおり
//  - 「話し終わった」の知らせがない → 声と書き起こしが止まってからの時間で判断する
//  - 道具（判決・調査）は裏方のモデルが選び、response.event に包まれて届く
const TICK = 40;
const TAIL = 900; // 声が止まってから、番が終わったとみなすまで
const VOICE = 0.012; // この大きさを超えたら、声が出ているとみなす
const IDLE = 5 * 60 * 1000; // だれも話さないまま開けっぱなしなら閉じる（分単位の料金なので）
const CHUNK = 350; // 1回の知らせは500トークンまで。日本語なので余裕をみる

export class GptLive {
  constructor({ open, speaker, instructions, opening, on, rtc = () => new RTCPeerConnection() }) {
    this.on = on;
    this.speaker = speaker;
    this.opening = opening;
    this.seq = 0;
    this.calls = new Map(); // 結果を待っている道具
    this.batch = []; // 裏方の返事が終わるまでためておく道具
    this.seen = new Set();
    this.quiet = false;
    this.accept = true;
    this.speaking = false;
    this.lastOut = -Infinity;
    this.lastTalk = performance.now();
    this.sentAt = -Infinity;
    this.connect(open, instructions, rtc).catch((e) => this.fail(e.name === "NotAllowedError" ? "マイクの許可が必要です" : e.message));
  }

  async connect(open, instructions, rtc) {
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (this.done) return this.release();
    // audio() が呼ばれている間だけ声を通す（一時停止・合議中は、アプリ側が呼ばない）
    this.track = this.mic.getAudioTracks()[0];
    this.track.enabled = false;
    const pc = (this.pc = rtc());
    pc.ontrack = (e) => this.play(e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => pc.connectionState === "failed" && this.fail("通信が切れました");
    pc.addTrack(this.track, this.mic);
    const dc = (this.dc = pc.createDataChannel("oai-events"));
    dc.onmessage = (e) => {
      try { this.receive(JSON.parse(e.data)); } catch (err) { console.warn("gpt-live event", err); }
    };
    dc.onclose = () => this.fail("通信が閉じました");
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    if (this.done) return this.release();
    const { sdp } = await open({ sdp: pc.localDescription.sdp, instructions, opening: this.opening });
    if (this.done) return this.release();
    await pc.setRemoteDescription({ type: "answer", sdp });
    this.startTimer = setTimeout(() => this.fail("GPT-Live が始まりませんでした"), 15000);
  }

  // 届いた声: 音声トラック → 大きさを測る → 音量 → いつもの speaker
  play(stream) {
    const ctx = this.speaker.ctx;
    // Chrome は、どこかの audio 要素につながっていないと WebRTC の音を流さない
    this.tap = new Audio();
    this.tap.muted = true;
    this.tap.srcObject = stream;
    this.tap.play?.()?.catch?.(() => {});
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 512;
    this.wave = new Float32Array(this.meter.fftSize);
    this.gain = ctx.createGain();
    ctx.createMediaStreamSource(stream).connect(this.meter);
    this.meter.connect(this.gain).connect(this.speaker.analyser);
  }

  get blocked() {
    return this.quiet || this.calls.size > 0;
  }

  tick(now = performance.now()) {
    if (this.track) this.track.enabled = !this.blocked && now - this.sentAt < 260;
    let loud = false;
    if (this.meter) {
      this.meter.getFloatTimeDomainData(this.wave);
      let sum = 0;
      for (const v of this.wave) sum += v * v;
      loud = Math.sqrt(sum / this.wave.length) > VOICE;
    }
    if (loud) this.output(now);
    if (this.gain) this.gain.gain.value = this.blocked || !this.accept ? 0 : 1;
    this.speaker.remote = this.speaking && !this.blocked && this.accept && now - this.lastOut < 400;
    if (this.speaking && now - this.lastOut > TAIL) {
      this.speaking = false;
      this.accept = true;
      this.on.turnComplete?.();
    }
    if (now - this.lastTalk > IDLE) this.fail("5分間、だれも話さなかったので閉じました");
  }
  output(now) {
    this.lastOut = this.lastTalk = now;
    this.speaking = true;
    this.spoke = true;
    // アプリが「今は聞かない」（一時停止・裁判長の待った）と答えたら、その間は音を出さない
    this.accept = this.blocked ? this.accept : this.on.audio?.("") !== false;
  }

  receive(m) {
    const now = performance.now();
    if (m.type === "session.started") {
      if (this.started) return;
      this.started = true;
      clearTimeout(this.startTimer);
      this.lastTalk = now;
      this.timer = setInterval(() => this.tick(), TICK);
      this.on.ready?.();
      // 開廷の一言は session.input で頼んであるが、必ず話すとは限らない。黙ったままなら一度だけうながす
      this.greetTimer = setTimeout(() => !this.spoke && this.say(this.opening), 4000);
    } else if (m.type === "session.input_transcript.delta") {
      this.lastTalk = now;
      if (m.delta) this.on.heard?.(m.delta);
    } else if (m.type === "session.output_transcript.delta") {
      if (!m.delta) return;
      this.output(now);
      if (!this.blocked) this.on.said?.(m.delta);
    } else if (m.type === "response.event") {
      this.backend(m.event ?? {});
    } else if (m.type === "session.closed") {
      this.fail(m.reason === "expired" ? "時間の上限になりました" : m.reason ?? "");
    } else if (m.type === "error") {
      console.warn("gpt-live", m.error?.code, m.error?.message);
      this.on.warn?.(m.error?.code ?? "error");
    }
  }
  backend(ev) {
    const item = ev.item;
    if (ev.type === "response.output_item.done" && item?.type === "function_call" && !this.seen.has(item.call_id)) {
      this.seen.add(item.call_id);
      let args = {};
      try { args = JSON.parse(item.arguments || "{}"); } catch {}
      this.batch.push({ id: item.call_id, name: item.name, args });
    } else if (ev.type === "response.completed" && this.batch.length) {
      const calls = this.batch.splice(0);
      for (const c of calls) this.calls.set(c.id, c.name);
      this.on.toolCall?.(calls);
    } else if (ev.type === "response.failed" || ev.type === "response.incomplete") {
      this.batch.length = 0;
    }
  }

  emit(type, data = {}) {
    if (!this.started || this.done || this.dc?.readyState !== "open") return false;
    this.dc.send(JSON.stringify({ type, event_id: `court_${++this.seq}`, ...data }));
    return true;
  }
  note(text) {
    for (const content of chunks(text)) this.emit("session.thinking.append", { delegation_id: null, content });
  }
  // 書記官への指示。長ければ前半を黙って渡し、最後だけ指示にする
  say(text) {
    const parts = chunks(text);
    const last = parts.pop();
    parts.forEach((p) => this.note(p));
    if (last) this.emit("session.instructions.append", { delegation_id: null, content: last });
  }
  // 話している途中で止めて、相手の続きを待たせる
  hush(text) {
    this.say(`いますぐ話すのをやめて、何も言わずに待つ。${text}`);
  }
  // 合議中など、画面が主役のあいだは声もマイクも止める
  mute(on) {
    this.quiet = on;
  }

  // ---- ここから下は live.js の Live と同じ入口 ----
  send(msg) {
    const content = msg.clientContent;
    if (content) {
      const text = content.turns.flatMap((t) => t.parts).map((p) => p.text ?? "").join("\n");
      if (this.photo) return this.showPhoto(text);
      return content.turnComplete === false ? this.note(text) : this.say(text);
    }
    const photo = msg.realtimeInput?.video;
    if (photo) this.photo = photo; // すぐ後に届く説明文と一緒に渡す
  }
  async showPhoto(text) {
    const { data, mimeType } = this.photo;
    this.photo = null;
    const url = await shrink(`data:${mimeType};base64,${data}`, Math.min(this.pc?.sctp?.maxMessageSize || 65536, 200000) - 2000);
    this.emit("response.item.create", {
      item: { type: "message", role: "user", content: [{ type: "input_text", text }, { type: "input_image", image_url: url }] },
    });
    this.emit("response.create");
  }
  audio() {
    this.sentAt = performance.now();
  }
  toolResponse(list) {
    for (const { id, response } of list) {
      if (!this.calls.delete(id)) continue;
      this.emit("response.item.create", { item: { type: "function_call_output", call_id: id, output: JSON.stringify(response) } });
    }
    if (!this.calls.size) this.emit("response.create");
  }
  close() {
    if (this.done) return;
    const closing = this.emit("session.close");
    this.done = true;
    this.stopLocal();
    // 終わりの知らせが相手に届くまで、少しだけつないでおく
    setTimeout(() => this.release(), closing ? 1500 : 0);
  }
  fail(reason) {
    if (this.done) return;
    this.emit("session.close");
    this.done = true;
    this.stopLocal();
    setTimeout(() => this.release(), 300);
    this.on.closed?.({ code: "GPT-Live", reason });
  }
  stopLocal() {
    clearInterval(this.timer);
    clearTimeout(this.startTimer);
    clearTimeout(this.greetTimer);
    if (this.gain) this.gain.gain.value = 0;
    if (this.speaker) this.speaker.remote = false;
    this.mic?.getTracks().forEach((t) => t.stop());
  }
  release() {
    this.mic?.getTracks().forEach((t) => t.stop());
    if (this.tap) this.tap.srcObject = null;
    this.pc?.close();
  }
}

function chunks(text) {
  const all = [...String(text)];
  const out = [];
  for (let i = 0; i < all.length; i += CHUNK) out.push(all.slice(i, i + CHUNK).join(""));
  return out;
}
function gathered(pc, ms = 2000) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((done) => {
    const t = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState !== "complete") return;
      clearTimeout(t);
      done();
    });
  });
}
// データチャネルで送れる大きさまで、写真を小さくする
async function shrink(url, limit) {
  if (url.length <= limit) return url;
  const img = new Image();
  img.src = url;
  await img.decode();
  let out = url;
  for (const width of [512, 384, 256, 192]) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = Math.round((width * img.naturalHeight) / img.naturalWidth);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    out = c.toDataURL("image/jpeg", 0.65);
    if (out.length <= limit) break;
  }
  return out;
}
