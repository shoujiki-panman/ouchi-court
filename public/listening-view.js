import { Conversation, connectBoard, seats } from "./listening.js";
import { Live, startMic } from "./live.js";

// Strip the private pairing fragment before any sharing or debug actions.
const fragment = new URLSearchParams(location.hash.slice(1));
const pairing = fragment.get("rdk");
if (pairing) history.replaceState(null, "", location.pathname + location.search);

export function listenTogether({ api, onStage, closeCourt }) {
  const $ = id => document.getElementById(id);
  const state = new Conversation();
  const field = $("listenerText");
  const synthesis = window.speechSynthesis;
  let active = true, socket, stopMic, idle, quietTimer, retry = 0;
  let caption = "", lastGesture = 0, lastRead = "", held = false;
  let lastApproval = -Infinity;
  let lastVoice = -Infinity, suppressUntil = 0, suppressEcho = false;

  function hush() {
    synthesis?.cancel();
    suppressEcho = false;
  }
  function say(text) {
    if (!synthesis || !window.SpeechSynthesisUtterance) return;
    hush();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = "ja-JP";
    line.rate = .95;
    line.onend = line.onerror = () => { suppressEcho = false; };
    suppressEcho = true;
    suppressUntil = performance.now()+Math.min(14000, 1500+200*text.length);
    synthesis.speak(line);
  }
  const listening = () => ["listen","check"].includes(state.phase);
  function draw() {
    if (!active) return;
    const { phase, seat, paused, draft, summary, feelings, action, consent } = state;
    const owner = seats[seat];
    const review = phase === "review", offer = phase === "offer", done = phase === "done";
    const pending = phase === "proposing" || phase === "summarizing";
    const text = review ? summary : offer ? action : draft;
    const lines = feelings.map((f, i) => seats[i]+"の気持ち　"+f);
    if (done) lines.push("今日の約束　"+action);
    const message = paused ? "一回、お茶でも飲もうか。続きはあとで大丈夫だよ。" :
      done ? "今日の判決です。"+lines.join("　") :
      offer ? seats[consent]+"さん、この約束ならどうかな？" :
      review ? summary ? owner+"さん、これで合ってる？　"+summary :
        "気持ちを決めつけたくないので、自分の言葉で書いてみてね。" :
      pending ? "今の話をまとめているよ。" :
      phase === "check" ? "ここまででいい？　続きがあったら聞くよ。" :
      draft ? "うん、聞いているよ。" : owner+"さん、どんなことがあったの？";
    if (lastRead !== message) {
      lastRead = message;
      onStage("judge", message, {fresh:true});
      if (paused || done || offer || review || phase === "check" || (!draft && !pending)) say(message);
      else hush();
    }
    $("listenerRecord").textContent = lines.join("\n");
    $("listenerRecord").hidden = paused || !lines.length;
    $("listenerLabel").textContent = review ? "自分の気持ちに近いように直せます" :
      offer ? "ふたりが次にすることを一つ" : owner+"の番　声でも文字でも話せます";
    $("listenerField").hidden = done || paused || pending;
    field.maxLength = review ? 100 : offer ? 70 : 1200;
    if (field.value !== text) field.value = text;
    $("listenerHint").textContent = paused ? "声の送信を止めています。再開しても話す順番はそのままです。" :
      done ? "ふたりとも、話してくれてありがとう。" :
      phase === "proposing" ? "ふたりの気持ちから、次にできることを考えています。" :
      pending ? "まとめを待たずに言い直すこともできます。" :
      offer ? "案を直すと、もう一度ふたりに聞きます。" :
      review ? "内容が違ったら、書き直すか「言い直す」を選んでね。" :
      "話し終わったら「ここまで」、やり直すときは「言い直します」。無言でも待ちます。";
    const ok = $("listenerOK");
    ok.hidden = paused || done || pending;
    ok.disabled = !text.trim() || (offer && /[。！？!?\n].+/.test(text.trim()));
    ok.textContent = offer ? seats[consent]+"が同意する" : review ? "これで合ってる" : "ここまで";
    $("listenerRedo").hidden = paused || offer || done || phase === "proposing";
    $("listenerRedo").textContent = review ? "言い直す" : "最初から言い直す";
    $("listenerMore").hidden = paused || !(review || phase === "summarizing");
    $("listenerRest").hidden = done;
    $("listenerRest").textContent = paused ? "ふたりで再開する" : "ひと休み";
    $("listenerExit").textContent = done ? "閉廷" : "今日はここまで";
    $("stage").dataset.listener = (paused || done || pending) ? "center" : String(offer ? consent : seat);
    if (done) disconnect();
  }
  function disconnect() {
    ++retry;
    clearTimeout(quietTimer);
    stopMic?.(); stopMic = null;
    socket?.close(); socket = null;
    idle?.(); idle = null;
    $("listenerMic").textContent = $("listenerCam").textContent = "";
    $("listenerConnect").hidden = true;
  }
  function resetBuffer() {
    clearTimeout(quietTimer);
    caption = "";
  }
  function pause() {
    if (state.paused) state.paused = false;
    else {
      if (caption && listening()) state.edit(state.draft+caption, performance.now());
      state.pause();
    }
    resetBuffer();
    draw();
  }
  function replace(text) {
    resetBuffer();
    state.edit(text, performance.now());
    draw();
  }
  async function request(body) {
    let id;
    try {
      return await Promise.race([api("/api/verdict",body),
        new Promise(resolve => { id = setTimeout(() => resolve({}), 12000); })]);
    } finally { clearTimeout(id); }
  }
  async function next(event) {
    if (state.paused || !active) return;
    if (listening() && caption) {
      flush(false);
      if (!listening() || state.paused) return;
    }
    if (state.phase === "offer") {
      // Two taps on the first participant's button are not two approvals.
      if (event && performance.now()-lastApproval < 1000) return;
      lastApproval = performance.now();
      state.agree(state.consent);
      draw();
      return;
    }
    resetBuffer();
    const job = state.phase === "review" ? state.accept(request) : state.finish(request);
    draw();
    await job;
    draw();
  }
  function flush(allowFinish = true) {
    const words = caption.trim();
    resetBuffer();
    if (!active || !words || state.paused || state.phase === "done") return;
    const command = words.replace(/[、。！？!?\s]/g, "");
    if (/^(ちょっと休憩|ひと休み|一休み)$/.test(command)) return pause();
    if (/^(言い直す|言い直します|最初から言い直す)$/.test(command)) {
      if (listening() || state.phase === "review") replace("");
      return;
    }
    if (state.phase === "review") {
      if (/^(これで合ってる|これで合っています)$/.test(command) && state.summary.trim()) next();
      else if (!/^(ここまで|以上です)$/.test(command)) replace(state.draft+" "+words);
      return;
    }
    if (!listening()) return;
    const end = words.match(/(?:^|[。！？!?\s])(ここまで|以上です)[。！？!?\s]*$/);
    const part = end ? words.slice(0,end.index+1).trim() : words;
    if (part && end?.index !== 0) replace(state.draft+part);
    if (end && allowFinish) next();
  }
  function heard(t) {
    if (!active || state.paused || held || !["listen","check","summarizing","review"].includes(state.phase)) return;
    const now = performance.now();
    if (state.phase !== "review") state.activity(now);
    hush();
    caption += t;
    if (state.pace.text(t,now)) return pause();
    clearTimeout(quietTimer);
    quietTimer = setTimeout(flush, 800);
    if (listening()) field.value = (state.draft+caption).slice(0,1200);
  }
  async function connect() {
    const attempt = ++retry;
    const current = () => active && attempt === retry;
    const micState = $("listenerMic");
    $("listenerConnect").hidden = true;
    micState.textContent = "マイクの準備中";
    function lost() {
      if (!current()) return;
      ++retry;
      stopMic?.(); stopMic = null;
      socket?.close(); socket = null;
      micState.textContent = "音声はオフ。文字入力で続けられます。";
      $("listenerConnect").hidden = false;
    }
    try {
      const {token,model} = await api("/api/token");
      if (!current()) return;
      socket = new Live({ token, model, setup:{
        generationConfig:{ responseModalities:["AUDIO"] },
        inputAudioTranscription:{},
        systemInstruction:{parts:[{text:"音声入力の文字起こし用です。司会、判決、質問、次の人への指名を行わないでください。"}]},
      }, on:{
        // Model audio, model text, tool calls and turnComplete never drive the court.
        heard:t => { if (current()) heard(t); },
        closed:lost, error:lost,
        ready:async () => {
          if (!current()) return;
          try {
            const stop = await startMic((b64, level) => {
              if (!current() || state.paused || held || ["offer","done","proposing"].includes(state.phase)) return;
              const now = performance.now();
              if (suppressEcho && now < suppressUntil) return;
              socket.audio(b64);
              if (!listening()) return;
              if (level > .065) {
                lastVoice = now;
                const checking = state.phase === "check";
                state.activity(now);
                if (checking) draw();
              }
              if (state.pace.level(level,now)) pause();
            });
            if (!current()) return stop();
            stopMic = stop;
            micState.textContent = "音声入力中";
          } catch { lost(); }
        },
      }});
    } catch { lost(); }
  }

  idle = connectBoard(pairing, input => {
    const now = performance.now(), before = state.phase;
    state.camera(input,now);
    held = state.cue === "overlap" && listening();
    $("listenerCam").textContent = (held ? "声の混入を避けるため、ひとりずつどうぞ" :
      state.cue === "unknown" ? "カメラ判定を保留中" :
      state.cue === "moving" ? "口元に動きあり" : "待っています") +
      (input.pitch === "error" ? "・うなずき未接続" : "");
    if (state.cue === "moving" && (listening() || state.phase === "review") &&
        suppressEcho && !state.paused) hush();
    if (state.phase !== before) draw();
    if (state.paused || !listening() || held || now-lastGesture < 4400) return "idle";
    const nod = state.cue === "moving" && now-lastVoice < 700;
    const wait = state.cue === "still" && now-lastVoice > 1600 && now-lastVoice < 4000;
    if (!nod && !wait) return "idle";
    lastGesture = now;
    return nod ? "nod" : "wait";
  });
  field.oninput = () => {
    resetBuffer();
    if (state.phase === "check") {
      state.edit(field.value, performance.now());
      draw();
    } else if (state.phase === "review") state.summary = field.value;
    else if (state.phase === "offer") state.changeAction(field.value);
    else state.edit(field.value, performance.now());
    // Preserve IME composition and caret during editing.
    $("listenerOK").disabled = !field.value.trim() ||
      (state.phase === "offer" && /[。！？!?\n].+/.test(field.value.trim()));
    if (state.phase === "offer") $("listenerOK").textContent = seats[0]+"が同意する";
  };
  $("listenerOK").onclick = next;
  $("listenerRest").onclick = pause;
  $("listenerRedo").onclick = () => { replace(""); field.focus(); };
  $("listenerMore").onclick = () => { replace(state.draft); field.focus(); };
  $("listenerConnect").onclick = connect;
  $("listenerExit").onclick = () => {
    active = false;
    ++state.revision;
    resetBuffer();
    disconnect();
    hush();
    field.value = "";
    $("listenerRecord").textContent = "";
    $("listeners").hidden = true;
    delete $("stage").dataset.listener;
    document.body.classList.remove("listening");
    onStage("judge","",{fresh:true});
    closeCourt();
  };
  $("listeners").hidden = false;
  draw();
  connect();
}
