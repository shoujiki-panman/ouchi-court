// おうち裁判の画面。書記官（と弁護人）は Gemini Live がリアルタイムに聞いて進め、
// 判決は3人の判事（別々の AI）の合議を、裁判長タヌキがまとめて言い渡す。
import { takePairing, Floor, connectEyes, DIRECTIONS } from "./court-eyes.js";
import { Live, Speaker, startMic } from "./live.js";
import { Duel, duelHost, isReply, needsHelp, possibleName, wantsTime } from "./duel.js";
import { Order, PACE, Pace } from "./pace.js";
import { ROBOT_RULES, RobotFace, SPIN_MS, drawRobotFace, points as pointsShow, spokenPenalty, spokenVerdict } from "./robot.js";
import { GptLive } from "./gpt-live.js";
import { VOICES, PACE_RULES, WAIT_RULES, isLocal, pickVoice, saveVoice, silenceMs, wantsRedo } from "./voice-mode.js";
import { sfx } from "./sfx.js";
import { PUNISHMENTS } from "./punishments.js";
import { addressedParty, selfNamedParty } from "./names.js";


// 司会のキレ（10/16「司会のキレが悪い」）
const MC_STYLE = `司会のしかた（いちばん大事）:
- テレビのバラエティの司会者のように、キレよく。1回のせりふは1〜2文・30字前後。長い説明・前置き・丁寧すぎる敬語（〜でしょうか、〜いただけますか）はやめて、親しみやすいタメ口寄りで話す。
- 最初は落ち着いて、ゆっくりやさしく。子どもが考えている間はせかさない。「テンポを上げて」の知らせが来たら速く短く熱く、「落ち着いて」の知らせが来たらまたゆっくりに戻す。
- 合いの手を入れる: 「さあ！」「おおっと！」「ここで！」「なるほどー！」「出たー！」。
- 相手の言葉を一言でツッコむ・まとめる（例:「プリン事件、勃発！」「それは聞き捨てならない！」）→ すぐ次の人に名前を呼んで1つだけ聞く。
- 同じ言い回しをくり返さない。子どもの言葉をそのまま拾って返す。`;

// ひとりで挑戦（お題で議論）のときの段取り
const SOLO = (topic, side, rv) => `あなたは「おうち裁判 ひとりで挑戦モード」の書記官タヌ吉（司会）。子ども1人が、お題についてライバル弁護士コン太と3分の議論バトルで対決する。
ルール（開廷のときに短く・はっきり伝える）: 3ラウンド勝負。子どもが意見を言うたびに判事が採点する。理由の強さで最大3点、具体例を出したら+1、コン太の反論に答えたら+1、「論破！」のあとにいい理由を言えたら+2、同じ理由の使い回しは−1。理由が弱いぶんはコン太の点になる。最終ラウンドは得点2倍！同点ならサドンデス。
ライバル・コン太の戦績: レベル${rv.level}、これまで子どもの${rv.wins}勝${rv.losses}敗${rv.draws ? `${rv.draws}引き分け` : ""}。${rv.wins + rv.losses + rv.draws === 0 ? "今日が初対決。" : rv.lastResult === "win" ? "前回は子どもが勝ったので、コン太はリベンジに燃えている（開廷のときコン太に一言言わせる）。" : rv.lastResult === "lose" ? "前回はコン太が勝ったので、コン太は少し得意げ（開廷のときコン太に一言言わせる）。" : ""}
お題:「${topic.motion}」
説明: ${topic.detail ?? topic.background}
賛成の例: ${topic.pro ?? "（自分で考えて）"}
反対の例: ${topic.con ?? "（自分で考えて）"}
子どもは「${side}」側。弁護人ポン子は子どもの味方（試合中は応援の一言だけ。アドバイスは試合のあとに画面で出す）。弁護人コン太は反対側のライバル。決めゼリフの音声は画面が担当する。
段取り:
1. 開廷！ルールを一言で。呼び名は画面の指定だけを使う。名前を聞いたり推測したりせず、すぐに2へ進む。
2. お題の説明と賛否の例を短く伝え、「ラウンド1！${side}側の${parties[0]}さん、どう思う？」と聞く。
3. 各ラウンド: 子どもが意見を言う → 採点の知らせが届いたら1文だけ実況 → 知らせの指示どおりに進める。アドバイスや説明は試合中にしない（白熱させる）。
コン太とポン子の決めゼリフは、画面が別の声で話す。あなたは司会のタヌ吉だけを演じ、コン太やポン子になりきって話さない。コン太の反論は画面の箱に出る。反論の知らせが来たら、司会として子どもに分かる言葉で言い直して伝え、知らせの指示どおりに聞く。
4. 「試合終了」の知らせが来たら「勝負あり！」とだけ言う。判決は画面が始めるので、ひとりで挑戦では call_judge を呼ばない（自分でラウンドを数えて終わらせない。採点の知らせが来るまで次へ進まない）。
5. 判決と罰ゲームのあと「これにて閉廷！」。
守ること: 子どもが話している途中で口をはさまない。子どもを言い負かして終わらせない。考えを言えたことを必ずほめる。日本語で話す。`;

const CALL_JUDGE = {
  name: "call_judge",
  description: "だれかが『判決お願いします』と言うか、判決ボタンが押されたときだけ呼ぶ（それより前に呼ばない）。3人の判事が合議し、裁判長タヌキが判決を言い渡す（判決の文はこの道具の結果で返る）。",
  parameters: {
    type: "OBJECT",
    properties: {
      plaintiff: { type: "STRING", description: "原告の名前" },
      defendant: { type: "STRING", description: "被告の名前" },
      summary: { type: "STRING", description: "争点と双方の言い分を3文で。証拠品があればそれも" },
    },
    required: ["plaintiff", "defendant", "summary"],
  },
  behavior: "BLOCKING",
};

// 舞台に立つ人
const INVESTIGATE = {
  name: "investigate",
  description: "調査官ホー（フクロウの探偵）に調べてもらう。だれかが「調べて」「本当？」「証拠がほしい」と言ったとき、証拠品タイムに証拠が足りないとき、事実を確かめたいときに呼ぶ。mode=search は資料を調べる、mode=illustrate はその場面の再現イラストを作る。",
  parameters: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING", description: "調べること、または再現したい場面（日本語で短く）" },
      mode: { type: "STRING", enum: ["search", "illustrate"], description: "search=調べる / illustrate=再現イラスト" },
    },
    required: ["query", "mode"],
  },
  behavior: "BLOCKING",
};

const CAST = {
  judge: { img: "img/tanuki.png", name: "裁判長タヌキ" },
  bailiff: { img: "img/bailiff.jpg", name: "書記官タヌ吉" },
  lawyerP: { img: "img/ponko.png", name: "弁護人ポン子" },
  lawyerD: { img: "img/konta.png", name: "弁護人コン太" },
  witness: { img: "img/witness.jpg", name: "証言台" },
  // ふたりで対戦のけんかした2人。絵は証言台の子どもを使い回し、輪の色で区別する（名前が分かったら名札に足す）
  plaintiff: { img: "img/witness.jpg", name: "原告" },
  defendant: { img: "img/witness.jpg", name: "被告" },
  detective: { img: "img/detective.jpg", name: "調査官ホー" },
};

// The two lawyers stay on the same sides as the poster. One speaker at a time.
const $ = (id) => document.getElementById(id);
// AI の返事・子どもの発言・URL の値を HTML に入れるときは必ず通す（タグとして動かないように）
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// リンクは http(s) だけ（javascript: などは捨てる）
const safeUrl = (u) => { try { const x = new URL(String(u ?? ""), location.href); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
const record = [];
const evidence = [];
let mode = "versus", topic = null, side = "賛成";
let live, stopMic, speaker, camStream, judging = false, speakingTurn = "", who = "", heardTurn = "", lastStatement = "";

const pass = () => $("pass").value || localStorage.getItem("ouchi-court-pass") || "";
// この端末の合図（乱数）。コン太の戦績を端末ごとに分けるためだけに使う。保存できない環境ではこのページの間だけ
let memCourtId = "";
const courtId = () => {
  try {
    let id = localStorage.getItem("ouchi.courtId");
    if (!id) localStorage.setItem("ouchi.courtId", (id = crypto.randomUUID()));
    return id;
  } catch {
    return (memCourtId ||= crypto.randomUUID());
  }
};
const api = async (path, body) => {
  const headers = { "content-type": "application/json", "x-passphrase": pass(), ...(path === "/api/rival" ? { "x-court-id": courtId() } : {}) };
  const r = await fetch(path, { method: "POST", headers, body: JSON.stringify(body ?? {}) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.status);
  return j;
};

// 舞台：立ち絵・名札・せりふの箱（1文字ずつ）
let typing = Promise.resolve();
let scene = 0; // 話し手が変わるたびに増やし、前の人の1文字ずつ表示を打ち切る
// 節目の記録（デモ動画の字幕合わせ用。?debug のときだけ）
// デモで文字から送った発言は、Live が書き起こしとして返してくることがあり二重に数えた（10/21）→ しばらく「聞こえた」を無視する
let ignoreHeardUntil = 0;
const evt = (kind, text = "") => window.__events?.push({ t: performance.now(), kind, text: String(text).slice(0, 80) });
function onStage(id, text, { fresh = false, shocked = false } = {}) {
  if (["witness", "plaintiff", "defendant"].includes(id)) boxHold = false;
  if (fresh) evt("stage", `${id}: ${text}`);
  const c = CAST[id];
  if (who !== id || fresh) {
    const changed = who !== id || shocked || $("heroImg").getAttribute?.("src") === "img/panic.png";
    who = id;
    $("stage").dataset.speaker=id;
    const pose = shocked && id==="lawyerD" ? "img/panic.png" : CAST.lawyerD.img;
    if($("rightCounsel").getAttribute?.("src")!==pose)$("rightCounsel").src=pose;
    if (changed) {
      $("hero").classList.add("swap");
      setTimeout(() => {
        if (who !== id) return;
        $("heroImg").src = shocked ? "img/panic.png" : c.img.replace(".jpg", ".png");
        $("hero").classList.remove("swap");
        const entry = { lawyerP: "enter-right", lawyerD: "enter-left", judge: "enter-zoom", detective: "enter-spin" }[id] ?? "enter-zoom";
        $("hero").classList.remove("enter-left", "enter-right", "enter-zoom", "enter-spin");
        void $("hero").offsetWidth;
        $("hero").classList.add(entry);
      }, 180);
    }
    $("nameplate").textContent = c.name;
    $("box").textContent = "";
    scene++;
    document.querySelectorAll(".seat").forEach((el) => el.classList.toggle("on", el.id === `seat-${id}`));
  }
  const mine = scene;
  typing = typing.then(async () => {
    for (const ch of text) {
      if (mine !== scene) return;
      $("box").textContent += ch;
      $("box").scrollTop = $("box").scrollHeight;
      await new Promise((r) => setTimeout(r, 28));
    }
  });
}
const talk = (on) => $("hero").classList.toggle("talk", on);
// コン太とポン子は、AIの司会とは別の声で、こちらから話させる（10/16「他のキャラが喋らない・切り替わらない」）
// 声は AivisSpeech で作っておいた決めゼリフ（public/voice/）。ブラウザの読み上げは声が変だった（10/16）
// 長いセリフは文字だけ出して、頭に短い決めゼリフの声を入れる（法廷バトルも一部だけ声が入る）
let npcTalking = false;
// コン太の反論を箱に出したまま、子どもが話し始めるまで書記官の文字で上書きしない
let boxHold = false;
const NPC_LINES = {
  lawyerD: { doukana: "それはどうかな？", chotto: "ちょっと待った！その意見には穴があるよ！", gunu: "ぐぬぬ……！そこを突かれるとは……！", iisugi: "くっ、今のはちょっと言いすぎたか……！", madamada: "まだまだ！次のラウンドで取り返してやる！", kuzurenai: "ふふん、ぼくの言い分は崩れないよ！", dousita: "どうした？撃ち抜けなかったみたいだね！", zannen: "残念！ぼくの勝ちが近づいてきたかな？", hantai: "でも、反対の理由だってちゃんとあるんだよ！", chigau: "本当にそうかな？ぼくはちがうと思うね！" },
  lawyerP: { nice: "ナイス論破！バッチリ効いたね！", sugoi: "すごい！コン太の弱いところ、ちゃんと見抜いたね！", daijoubu: "だいじょうぶ！次で取り返そう！", oshii: "おしい！黄色いところをよく見てね！", gyakuten: "まだ逆転できるよ、がんばって！" },
};
// key: 決めゼリフ（声あり）。text を渡すと、声は key、画面の文字は text
function npcSay(id, key, text) {
  evt("npc", `${id}: ${text ?? NPC_LINES[id][key]}`);
  const line = text ?? NPC_LINES[id][key];
  onStage(id, line, { fresh: true, shocked: id === "lawyerD" && ["gunu","iisugi"].includes(key) });
  note(CAST[id].name, line);
  closeNote();
  if (paused) return new Promise((r) => setTimeout(r, 1200));
  return new Promise((done) => {
    const a = new Audio(`voice/${id === "lawyerD" ? "kon" : "pon"}-${key}.mp3`);
    a.volume = 0.95;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      npcTalking = false;
      talk(false);
      // 文字だけの続きがあるときは、読む時間を少し置く
      setTimeout(done, text ? Math.min(2500, text.length * 60) : 250);
    };
    a.onended = end;
    a.onerror = end;
    npcTalking = true;
    talk(true);
    beat?.loud(false);
    a.play().catch(end);
    setTimeout(end, 6000);
  });
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
(function lipsync() {
  const amp = npcTalking ? 0.25 + 0.35 * Math.abs(Math.sin(performance.now() / 90)) : speaker ? speaker.level() : 0;
  $("hero").style.setProperty("--amp", amp.toFixed(3));
  document.querySelector(".seat.on")?.style.setProperty("--amp", amp.toFixed(3));
  requestAnimationFrame(lipsync);
})();
function motion(cls, ms = 600) {
  $("hero").classList.remove(cls);
  void $("hero").offsetWidth;
  $("hero").classList.add(cls);
  setTimeout(() => $("hero").classList.remove(cls), ms);
}
function speedLines() {
  $("speed").classList.remove("on");
  void $("speed").offsetWidth;
  $("speed").classList.add("on");
}
function jiggleSeats() {
  document.querySelectorAll(".seat").forEach((el, i) => {
    setTimeout(() => {
      el.classList.remove("jiggle");
      void el.offsetWidth;
      el.classList.add("jiggle");
    }, i * 60);
  });
}

// 子どもの発言を、法廷を横切って飛ばす。言い分の要（勝手に・わざと・先に 等）は金色に。タップで論破
const WEAK = /(勝手に|わざと|先に|ずっと|全部|絶対|いつも|だって|ちょっとだけ|知らなかった|してない|やってない|〇〇のせい)/g;
function flyStatement(text) {
  const t = text.trim();
  if (t.length < 4) return;
  lastStatement = t;
  if (/^(?:名前は|呼び名は|名前が違|名前を訂正)/.test(t)) return;
  heat(8);
  react("statement");
  if (!duel) lawyersCheck(t); // ふたりで対戦は duel.js が採点する
  const el = document.createElement("div");
  el.className = "fly display";
  el.style.top = `${18 + Math.random() * 38}%`;
  el.innerHTML = t.replace(/[<>&]/g, "").replace(WEAK, "<b>$1</b>");
  if (mode === "solo") el.classList.add("mine");
  else el.onclick = () => ronpa(t, el);
  $("stage").append(el);
  setTimeout(() => el.remove(), 9500);
}
async function ronpa(statement = lastStatement, el) {
  if (!live || !statement) return;
  el?.classList.add("hit");
  ronpaCount++;
  ronpaBoost = true;
  ronpaArmed = true;
  heat(25);
  if (!duel) score(100, "論破");
  react("ronpa");
  await shout("論破！");
  if (duel) return; // 3ラウンドの順番を止めないよう、演出だけ出す
  live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（だれかが「${statement}」という発言に「論破！」と言いました。どこがおかしいと思ったのか、論破した人に名前と理由を聞いてください）` }] }], turnComplete: true } });
  note("論破", statement);
}
// 状態の一行は、エラーのときだけ出す（ふだんの「開廷中」などは画面に出さない 10/21）
const status = (t, err = false) => {
  $("status").textContent = t;
  $("status").classList.toggle("err", err);
};
function note(whoName, text) {
  const last = record[record.length - 1];
  if (last && last.who === whoName && !last.closed) last.text += text;
  else record.push({ who: whoName, text });
  $("log").textContent = record.map((r) => `${r.who}: ${r.text}`).join("\n");
}
const closeNote = () => record.length && (record[record.length - 1].closed = true);

const CALL = "そこ、ヘン！";
// Live transcribes one utterance in chunks. Match a cue once, even across chunks.
function hasCall(text){
  const clean=text.normalize("NFKC").replace(/[、。,.!?！？\s「」]/gu,"");
  return /そこ(?:ヘン|へん|変)(?!更|換|数|形|え|わ)|異議あり|いぎあり/u.test(clean);
}
function canCall(){
  return mode==="versus" && !!duel && !duel.done && !npcTalking && !judging && !paused && !judged && !userClosed;
}
function showCall(){
  if(!canCall() || (floor && !floor.objection(performance.now())))return false;
  objectionCount++;
  heat(15);
  react("objection");
  shout(CALL);
  return true;
}
async function shout(word = CALL) {
  evt("shout", word);
  const el = $("shout");
  el.textContent = word;
  el.classList.toggle("gold", word.startsWith("閉廷"));
  speedLines();
  motion("lunge", 560);
  el.classList.remove("on");
  void el.offsetWidth;
  el.classList.add("on");
  $("stage").classList.remove("shake");
  void $("stage").offsetWidth;
  $("stage").classList.add("shake");
  flash();
  if (speaker) await (word===CALL ? sfx.partnerCall(speaker.ctx) : sfx.objection(speaker.ctx));
}
function flash() {
  $("flash").classList.remove("on");
  void $("flash").offsetWidth;
  $("flash").classList.add("on");
}
function stamp(text) {
  evt("stamp", text);
  $("stamp").textContent = text;
  $("stamp").classList.remove("on");
  void $("stamp").offsetWidth;
  $("stamp").classList.add("on");
  setTimeout(() => $("stamp").classList.remove("on"), 4500);
}

const eyeKey = takePairing(location,history);
const rdkInfo = msg => { $("rdkinfo").textContent = "RDK　"+msg };
if(eyeKey)rdkInfo("ストーリー・開廷後に判定開始");else $("rdkinfo").hidden=true;
let floor = null, disconnectEyes = null;
// 書記官の声の担当（voice-mode.js）。ふたりで対戦だけ切り替わる
let voicePick = pickVoice(location, globalThis.localStorage);
const voiceNow = () => mode === "versus" ? voicePick : "gemini";
function closeEyes() {
  disconnectEyes?.();
  disconnectEyes = floor = null;
  delete $("stage").dataset.gaze;
  delete $("stage").dataset.eyes;
  $("courtPartner").removeAttribute("title");
}

function startEyes(gen) {
  if (!eyeKey || gen !== courtGen || userClosed) return;
  const cues = floor = new Floor();
  cues.holdEnabled = mode==="versus";
  const callSeat = i => parties[i] ? parties[i]+"さん" : i === 0 ? "原告さん" : "被告さん";
  const order = new Order();
  const remind = text => live.send({clientContent:{turns:[{role:"user",parts:[{text}]}],turnComplete:true}});
  disconnectEyes = connectEyes(eyeKey, data => {
    if (gen !== courtGen || userClosed || judging || judged || adjourned || paused ||
        document.hidden || $("cam").style.display === "block") {
      rdkInfo("判定休止中"); cues.reset();
      delete $("stage").dataset.gaze;
      mouthBusy = false;
      stillSince = null;
      return robotLook("center", data);
    }
    const available = data?.fresh?.body || data?.fresh?.face;
    $("stage").dataset.eyes = available ? "on" : "off";
    $("courtPartner").title = available ? "スタックちゃん・カメラ接続中" : "カメラ待機中・声で続けられます";
    const allowHand=canCall();
    if(!allowHand){
      cues.queued=null;
      data?.hands?.forEach((seq,i)=>{if(seq>0)cues.lastHand[i]=Math.max(cues.lastHand[i],seq)});
    }
    const now=performance.now();
    const {events, look, lift} = cues.sample(data, now, speaker.busy);
    const seat=cues.participant(now);
    const info=$("rdkinfo");
    if(info.style)info.style.pointerEvents=cues.conflict?"auto":"none";
    info.onclick=cues.conflict?()=>cues.reset():null;
    const robot=({"wifi-wait":"本体の応答待ち","wifi-ready":"Wi-Fi接続・頭にタッチ","wifi-on":"首振りON",usb:"USB送信",fault:"USBエラー"})[data?.output] || "画面のみ";
    const face=!data?.fresh.face?"顔待ち":cues.conflict?"着席後ここを押して再判定":seat>=0?
      (mode==="solo"?callSeat(0):callSeat(seat))+" 発言中":lift>=0?(lift?"右":"左")+"の口角↑":
      (data.faces??0)+"人検出";


    rdkInfo(!data?"通信待ち":robot+" ／ "+face+(allowHand && data.fresh.body?" ／ 挙手受付中（1秒）":data.fresh.body?" ／ 映像受信":""));
    // 番の子を向く。割り込んだ子には、注意する間だけ向く
    mouthBusy = !!duel && !!data?.fresh?.face && ["moving", "open"].includes(data.mouths[duel.next]);
    stillSince = data?.fresh?.face && data.mouths.every((m) => m === "still") ? (stillSince ?? now) : null;
    if (duel && !duel.done && !speaker.busy && !judging) {
      const count = order.sample(seat, duel.next, now - pace.turnAt, now);
      if (count) keepOrder(1 - duel.next, count);
    }
    const facing = duel && !duel.done ? (now < orderUntil ? 1 - duel.next : duel.next) : look;
    const direction = DIRECTIONS[facing] ?? "center";
    $("stage").dataset.gaze = direction;
    for (const event of events) {
      if(mode==="solo")continue;
      const name = callSeat(event.seat);
      evt("eyes", event.type+" "+event.seat);
      if (duel && (event.type === "invite" || event.type === "prompt")) continue; // 順番と待ち時間は、3ラウンドの進行が決める
      if (event.type === "hand") {
        shout(CALL);
      } else if (event.type === "invite") {
        const order = event.both ? "二人とも挙手。順番に聞く。" : "";
        remind("（"+order+name+"が挙手。今の人が話し終えたらタヌ吉が「"+name+"、どうぞ！」と一言。「そこ、ヘン！」の演出は再生済み。）");
      } else if (event.type === "hold") {
        speaker.stop();
        beat?.loud(false);
        talk(false);
        speakingTurn = "";
        lastCalled = event.seat;
        closeNote();
        onStage("judge", name+"、続きどうぞ。", {fresh:true});
        shout("続き、どうぞ！");
        // Keep the same floor in Live's context. No extra model turn during the pause.
        duelUndo(event.seat);
        const keep = "（裁判長が続きを促しました。直前の指名は保留。"+name+"が話を続けます。タヌ吉はその続きを聞いてから進行。）";
        if (live.hush) live.hush(keep);
        else live.send({clientContent:{turns:[{role:"user",parts:[{text:keep}]}],turnComplete:false}});
      } else if (event.type === "prompt") {
        remind("（タヌ吉が同じ"+name+"に「まだ続きある？」と一度だけ短く聞いて待つ。）");
      }
    }
    return robotLook(direction, data);
  });
}

// ロボへの合図。RDK 側が cues に対応しているときだけ送り、画面の助手も同じ合図で動かす
//   hint=乗り出す / hurry=1秒ごとに急かす / order=静粛に / pass=時間切れ / round=次のラウンド / verdict=判決 / dance=ロボットダンス
let robotCue = null, robotCues = [], cueCount = 0, cueTimer, orderUntil = -Infinity, mouthBusy = false, stillSince = null;
function cue(name) {
  robotCues.push((robotCue = { cue: name, n: ++cueCount }));
  if (robotCues.length > 4) robotCues.shift(); // 通信が止まっていた間の古い合図は捨てる
  evt("cue", name);
  delete $("stage").dataset.cue;
  void $("stage").offsetWidth;
  $("stage").dataset.cue = name;
  clearTimeout(cueTimer);
  cueTimer = setTimeout(() => delete $("stage").dataset.cue, 900);
}
// 椅子の動きが決まるまでは、今のスタックチャンの顔（笑顔・びっくり）でも合図が分かるようにする
function robotLook(look, data) {
  if (!duel) return look;
  if (robotFacing !== null) look = DIRECTIONS[robotFacing] ?? "center"; // 判決と罰ゲームは、画面が向きを決める
  robotSide = look;
  const face = $("stage").dataset.cue && data?.expressions && { face: ["order", "pass", "hurry"].includes(robotCue.cue) ? "wow" : "smile" };
  const next = data?.cues && robotCues.shift(); // 続けて出た合図も、1つずつ順に送る
  const show = robotOnly && data?.shows && robotFace.at(performance.now(), robotTalking());
  const led = data && "shows" in data && (robotFacing !== null || !duel.done);
  return next || face || show || led ? { look, ...next, ...face, ...(show && { show }), ...(led && { led }) } : look;
}

let robotPick = false;
try { robotPick = isLocal(location) && (localStorage.getItem("court-robot") === "1" || new URLSearchParams(location.search).has("robot")); } catch {}
// ロボット版（画面なし）。Mac には、大人用に「顔に出ているもの」の控えだけを映す
let robotOnly = false, robotFacing = null, robotSide = "center", roundBreak = false, localTalk = false, robotTimer;
const robotFace = new RobotFace();
const robotTalking = () => localTalk || !!speaker?.busy;
const robotShow = (show, hold) => robotOnly && robotFace.put(show, performance.now(), hold);
function openRobot() {
  robotOnly = !!duel && robotPick;
  robotFacing = null;
  roundBreak = false;
  robotFace.put(null, 0);
  clearInterval(robotTimer);
  $("robotPanel").hidden = !robotOnly;
  if (!robotOnly) return;
  const g = $("robotFace").getContext("2d");
  let last, since = 0;
  robotTimer = setInterval(() => {
    const now = performance.now(), show = robotFace.at(now, robotTalking());
    if (show !== last) [last, since] = [show, now];
    $("robotFace").dataset.show = show ?? "";
    if (!eyeKey && !duel.done) robotSide = DIRECTIONS[now < orderUntil ? 1 - duel.next : duel.next];
    if (robotFacing !== null) robotSide = DIRECTIONS[robotFacing] ?? "center";
    drawRobotFace(g, show, robotSide, now - since);
    $("robotNote").textContent = duel.done ? `試合終了　${duelName(0)} ${duel.totals[0]} - ${duel.totals[1]} ${duelName(1)}` : `ラウンド${duel.round}　${duelName(duel.next)}さんの番　${duel.totals.join(" - ")}`;
  }, 60);
}
// Mac に入っている声で言う（AI の声が間に合わない・通信が切れたときの控え）
function sayLocal(text) {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve();
  localTalk = true;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.onend = u.onerror = done;
    setTimeout(done, 2000 + text.length * 250); // 終わりの知らせが来ないこともある
    synth.speak(u);
  }).finally(() => (localTalk = false));
}
const judgeVoice = (text) => api("/api/voice", { text }).catch(() => null);
async function sayAs(voiceP, text, wait = 8000) {
  const voice = await Promise.race([voiceP, new Promise((r) => setTimeout(() => r(null), wait))]);
  if (!voice?.audio) return sayLocal(text);
  await (voice.mimeType?.includes("wav") ? speaker.playWav(voice.audio) : speaker.play(voice.audio));
}
let quietVoice = null; // 「静粛に！」は待たせられないので、開廷のときに用意しておく

async function openCourt(resume = false) {
  $("intro").classList.add("hide");
  $("topics").style.display="none";
  document.body.classList.add("inCourt");
  $("changeName").textContent=mode==="solo"?"名前の変更":"原告の名前";
  closeEyes();
  userClosed = false;
  const gen = ++courtGen;
  $("hearingTitle").textContent=mode==="solo"?"ひとりで挑戦":"ふたりで対戦";
  if (!resume) {
    duel = mode === "versus" ? new Duel() : null;
    openRobot();
    STEPS = mode === "solo" ? SOLO_STEPS : VERSUS_STEPS;
    stepNow = -1;
    step("open");
    paused = false;
    $("paused").classList.remove("on");
  }
  if (!resume) {
    parties.length = 0;
    parties.push(cleanName($("courtName").value) || (mode==="solo"?"チャレンジャー":"原告"));
    if(mode==="versus") parties.push(cleanName($("courtOther").value)||"被告");
    lastCalled = -1;
    CAST.plaintiff.name = "原告";
    CAST.defendant.name = "被告";
    record.length = 0;
    evidence.length = 0;
    $("evidence").innerHTML = "";
    $("log").textContent = "";
    $("box").textContent = "";
    heatVal = 0;
    tempo = "calm";
    investigations = 0;
    soloScore = { player: 0, rival: 0 };
    arguing = false;
    rounds = 0;
    suddenDeath = false;
    extraRound = false;
    gameOver = false;
    if (mode !== "solo") bullets = [];
    ronpaArmed = false;
    breakdown = { reason: 0, example: 0, counter: 0, ronpa: 0, repeat: 0, final: 0, noreason: 0, through: 0 };
    rebutted = false;
    roundWins = { player: 0, rival: 0 };
    best = { text: "", strength: -1 };
    hints = [];
    clearInterval(soloClock);
    $("result").classList.remove("on");
    STEPS = mode === "solo" ? SOLO_STEPS : VERSUS_STEPS;
    $("soloScore").style.display = mode === "solo" ? "flex" : "none";
    if (mode === "solo") showSoloScore();
    $("balP").textContent = mode === "solo" ? `あなた（${side}）` : "原告";
    $("balD").textContent = mode === "solo" ? "コン太（反対側）" : "被告";
    showParties();
    balanceVal = 0;
    $("balMark").style.left = "50%";
    if (duel) {
      $("soloScore").style.display = "flex";
      showDuelScore();
    }
  }
  if (!resume) {
    shownPhase = "";
    $("objection").classList.remove("glow");
    heardTurn = "";
  }
  $("resume").style.display = "none";
  if (resume) {
    stopMic?.();
    beat?.stop();
  }
  judged = resume ? judged : false;
  adjourned = false;
  localStorage.setItem("ouchi-court-pass", pass());
  $("open").disabled = true;
  status("開廷の準備中…");
  try {
    const voice = voiceNow();
    const { token, model } = voice === "gpt" ? {} : await api("/api/token");
    if(gen!==courtGen||userClosed)return;
    speaker = new Speaker();
    onStage("judge", "これより、おうち裁判を開廷します。", { fresh: true });
    if (!resume) await sfx.fanfare(speaker.ctx);
    if(gen!==courtGen||userClosed)return;
    beat = sfx.bgm(speaker.ctx, msg=>{
      $("music").title=msg;
      $("music").textContent=msg.includes("内蔵")?"BGM 再試行":msg.replace("オン","ON").replace("オフ","OFF");
    },window.courtMuted===true); // 魔王魂のBGM（落ち着き→議論→白熱）
    if (!resume) {
      heatVal = 0;
      points = 0;
      combo = 0;
      ronpaCount = objectionCount = evidenceCount = 0;
      $("pts").textContent = "0";
    }
    heat(0);
    if (gen !== courtGen || userClosed) return;
    const restart = resume && record.length ? `接続が切れたので再開します。これまでの法廷記録:\n${record.map((r) => `${r.who}: ${r.text}`).join("\n").slice(-3000)}\n続きから進めてください（開廷の宣言はしない）。${duel && !duel.done ? `いまはラウンド${duel.round}、次は${duelName(duel.next)}さん。` : ""}${judged ? "判決はもう出ています。" : ""}` : "開廷してください。";
    const instructions = `${mode === "solo" ? SOLO(topic, side, rivalInfo) : duelHost}\n${nameRule()}\n\n${MC_STYLE}${voice === "gemini" ? "" : `\n\n${duel ? PACE_RULES : WAIT_RULES}`}${duel && robotOnly ? `\n\n${ROBOT_RULES}` : ""}`;
    const connect = (opts) => voice === "gpt"
      ? new GptLive({ open: (body) => api("/api/gpt-live", body), speaker, instructions, opening: restart, on: opts.on })
      : new Live(opts);
    live = connect({
      token,
      model,
      setup: {
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } } },
        systemInstruction: { parts: [{ text: instructions }] },
        tools: [{ functionDeclarations: [CALL_JUDGE, INVESTIGATE] }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: silenceMs(mode, voice) } },
      },
      on: {
        ready: async () => {
          if (gen !== courtGen || userClosed) return;
          startEyes(gen);
          if (voice !== "gpt") live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: restart }] }], turnComplete: true } }); // GPT-Live は接続のときに渡してある
          try {
            const stop = await startMic((b64, lvl) => {
              if (gen !== courtGen || userClosed || judging || paused || npcTalking) return;
              floor?.level(lvl, performance.now(), speaker.busy);
              if (lvl > 0.08 && !speaker.busy) voiceAt = performance.now();
              live.audio(b64);
            });
            if (gen !== courtGen || userClosed) return stop();
            stopMic = stop;
            if (robotOnly) quietVoice ??= judgeVoice("静粛に！");
            if (duel) {
              pace.begin(performance.now());
              clearInterval(quietTimer);
              quietTimer = setInterval(() => (gen !== courtGen || userClosed ? clearInterval(quietTimer) : quietCheck()), 200);
            }
            status("マイク ON　そのまま話してね");
          } catch (e) {
            status(`マイクが使えません（${e.message}）。ブラウザのマイクの許可を確かめてください。`, true);
          }
          ["close", "objection", "evidenceBtn", "ronpa", "verdictBtn", "pauseBtn"].forEach((id) => ($(id).disabled = false));
        },
        audio: (b64) => {
          if (gen !== courtGen || paused || userClosed || floor?.drop || floor?.waiting) return false;
          if(mode==="versus")floor?.response(performance.now());
          clerkSpoke = true;
          talk(true);
          beat?.loud(true);
          if (b64) speaker.play(b64); // GPT-Live の声は音声トラックで直接届く
        },
        heard: (t) => {
          if (gen !== courtGen || userClosed || Date.now() < ignoreHeardUntil) return;
          floor?.heard(performance.now());
          // 書記官が言い終わったとたんに話し始めた子の言葉も、次の1手として数える（番の終わりの知らせは少し遅れて届く）
          if (duel && clerkSpoke && !speaker.busy) speakingTurn = "";
          if (/論破|ろんぱ/.test(t)) ronpa();
          else if (!hasCall(heardTurn) && hasCall(heardTurn+t)) showCall();
          const sid = childSeat(heardTurn + t);
          if (who !== sid) onStage(sid, "", { fresh: true });
          onStage(sid, t);
          const seen=mode==="versus" ? floor?.participant(performance.now()) : -1;
          note(seen>=0 && sid===(seen?"defendant":"plaintiff") ? (seen?"被告":"原告") : "証言台", t);
          heardTurn += t;
          heardAt = performance.now();
          if ((duel || voice !== "gemini") && wantsRedo(heardTurn)) redoStatement(sid);
          else if (duel && wantsTime(heardTurn)) pace.more(heardAt); // 「待って」
        },
        said: (t) => {
          if (gen !== courtGen || userClosed || floor?.drop || floor?.waiting) return;
          if(mode==="versus")floor?.response(performance.now());
          if (/これにて閉廷|閉廷します|閉廷！/.test(speakingTurn + t)) adjourn();
          const said = speakingTurn + t;

          if (mode === "solo" && !arguing && /お題/.test(said)) step("topic");
          if (mode === "solo" && !arguing && /ラウンド1|どう思う/.test(said)) {
            arguing = true;
            beat?.level(0.5);
            step("r1");
            startSoloClock();
          }
          if (/証拠品タイム|証拠(品|になる|はある|を見せ)/.test(speakingTurn + t)) phase("evidence");
          // 書記官が話し始めたあとに遅れて届いた文字起こしの切れ端は、次の人の1手に数えない
          if (heardTurn && !(duel && speakingTurn)) {
            duelPlay(heardTurn);
            flyStatement(heardTurn);
            heardTurn = "";
          }
          speakingTurn += t;
          // ふたりで対戦：書記官が呼びかけた人（「ハナさん、どうぞ」など）を、次に話す子どもの手がかりにする
          // 呼びかけだけを数え、「アカさんに」のような言及では動かさない（names.js）
          if (mode !== "solo") {
            const called = addressedParty(speakingTurn, parties);
            if (called >= 0) lastCalled = called;
          }
          // 名乗ったらその人に切りかえる（文の途中でも）。「コン太、どうぞ」のような呼びかけでは切りかえない
          const tail = speakingTurn.slice(-24);
          const named = /ポン子(です|よ！|だよ)|弁護人ポン子/.test(tail) ? "lawyerP" : /コン太(です|だ！|だよ|様)|弁護人コン太/.test(tail) ? "lawyerD" : /タヌ吉(です|だよ)|書記官タヌ吉/.test(tail) ? "bailiff" : null;
          const id = named ?? (speakingTurn.length === t.length ? "bailiff" : who);
          // 声の高さもキャラごとに変える（音声は文字起こしとほぼ同じ順で届くので、名乗った所から切りかわる）
          if (boxHold) {
            note(CAST.bailiff.name, t);
            return;
          }
          if (who !== id) {
            speakingTurn = t;
            onStage(id, t, { fresh: true });
          } else onStage(id, t);
          note(CAST[id].name, t);
        },
        interrupted: () => {
          if (gen !== courtGen) return;
          floor?.endResponse();
          clerkSpoke = false;
          if (duel) speakingTurn = ""; // 割り込んだ発言は、次の1手として数える
          beat?.loud(false);
          speaker.stop();
          talk(false);
        },
        turnComplete: () => {
          if (gen !== courtGen) return;
          floor?.endResponse();
          dbg.tc++;
          turnWaiters.splice(0).forEach((r) => r());
          if (speaker) speaker.rate = 1; // 次の番は書記官の声から
          if (duel && speakingTurn && !isReply(heardTurn)) heardTurn = "";
          speakingTurn = "";
          clerkSpoke = false;

          setTimeout(() => !speaker.busy && beat?.loud(false), 600);
          closeNote();
          setTimeout(() => !speaker.busy && talk(false), 400);
        },
        toolCall: (calls) => {
          if (gen !== courtGen || userClosed) return;
          if (floor?.drop || floor?.waiting) {
            live.toolResponse(calls.map(({id,name}) => ({id,name,response:{result:"まだ話の途中。判決や調査は保留。"}})));
            return;
          }
          calls.forEach(c => c.name === "investigate" ? investigateCall(c) : judge(c));
        },
        goAway: () => status("まもなく接続が切れます（10分ごと）"),
        closed: (e) => {
          if (gen !== courtGen) return;
          closeEyes();
          if (userClosed) return status("閉廷しました");
          beat?.loud(false);
          if (robotOnly && !judged) sayLocal("通信が切れました。おとなの人を呼んでね。");
          status(`接続が切れました（${e?.code ?? ""} ${e?.reason ?? ""}）。「再開する」で続きから始められます。`, true);
          $("resume").style.display = "inline-block";
        },
        error: (m) => status(m, true),
      },
    });
  } catch (e) {
    if(gen!==courtGen||userClosed)return;
    $("resume").style.display="inline-block";
    status(`開廷できませんでした: ${e.message}`, true);
    $("open").disabled = false;
  }
}

// 「言い直します」：今の人の、まだ言い切っていない発言を取り消して、同じ人の番のまま待つ
function redoStatement(seat) {
  const last = record[record.length - 1];
  if (last && !last.closed && last.who !== CAST.bailiff.name) record.pop();
  $("log").textContent = record.map((r) => `${r.who}: ${r.text}`).join("\n");
  heardTurn = "";
  pace.restart(performance.now());
  evt("redo", seat);
  onStage(seat, "", { fresh: true });
  status("言い直しOK。最初からどうぞ");
  const again = `（${CAST[seat].name}が言い直します。直前の発言は取り消し。相づちも入れず、同じ人の話を最初から聞く。）`;
  if (live.hush) live.hush(again);
  else live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: again }] }], turnComplete: false } });
}

// 判事たちの合議：3人がそれぞれ票を入れ、裁判長タヌキがまとめて言い渡す
let judged = false;
let userClosed = false;
// 試合・閉廷のあと：書記官の最後の声が鳴り終わるのを待って（最長 ms）、マイクと Live を閉じる。
// userClosed を立てるので「接続が切れたので再開」は出ない。閉廷ボタン・もう一回はそのまま使える（10/21 結果のあとも話し続け、スペイン語になった）
// courtGen：待っているあいだに「もう一回！」で新しい試合が始まったら、そちらは閉じない
const turnWaiters = [];
let courtGen = 0;
async function closeAfterSpeech(ms = 6000) {
  if (userClosed) return;
  const gen = courtGen;
  const end = Date.now() + ms;
  await new Promise((r) => {
    turnWaiters.push(r);
    setTimeout(r, ms);
  });
  while (Date.now() < end && speaker?.busy) await new Promise((r) => setTimeout(r, 200));
  if (gen === courtGen) shutLive();
}
function shutLive() {
  if (userClosed) return;
  userClosed = true;
  closeEyes();
  evt("live", "closed");
  stopMic?.();
  stopMic = null;
  live?.close();
  status("閉廷しました");
}
// 書記官（AI）への返事：道具の呼び出しから来たときは toolResponse、コードから始めたときは普通の知らせ
function reply(call, result) {
  if (call.id) live.toolResponse([{ id: call.id, name: call.name, response: { result } }]);
  else live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（${result}）` }] }], turnComplete: true } });
}
async function judge(call) {
  evt("judge", call.id ? "ai" : "code");
  if (call.name !== "call_judge") return;
  boxHold = false;
  // ひとりで挑戦の判決は、点数をつけ終えた画面だけが始める（書記官が先に呼ぶと最終ラウンドの点が入らない 10/16）
  if (mode === "solo" && call.id && !gameOver) {
    reply(call, "まだ試合中。判決は画面が始めるので待つ。今のラウンドの採点の知らせを待ってから進める。");
    return;
  }
  if (duel && !judged) {
    duelPlay(heardTurn);
    heardTurn = "";
    if (!duel.done) return reply(call, `まだラウンド${duel.round}。判決は3ラウンド終わったら画面が始める。${duelName(duel.next)}さんに${duel.label}を一言で聞いて。`);
  }
  if (judged) {
    if (call.id) reply(call, "判決はもう出ている。くり返さず、罰や仲直りを確かめて閉廷する。");
    return;
  }
  judged = true;
  live.mute?.(true); // GPT-Live は合議中も話せてしまうので、判決が済むまで止める
  if (!duel) closeEyes(); // ふたりで対戦は、判決と罰ゲームの合図をロボへ送るため、つないだままにする
  endTurn();
  step("verdict");
  judging = true;
  closeNote();
  onStage("judge", "ただいま、判事たちが合議中です……", { fresh: true });
  status("合議中…");
  beat?.stop();
  const drum = sfx.drumroll(speaker.ctx, 12);
  try {
    const names = mode === "solo" ? [parties[0] ?? "プレイヤー", "コン太"] : [duelName(0), duelName(1)];
    const soloNote = mode === "solo" ? `（ひとりで挑戦モード: お題「${topic?.motion}」。ポイント あなた${soloScore.player} - ${soloScore.rival}コン太（多い方を勝ちにする）。子ども=${parties[0] ?? "プレイヤー"}（${side}）vs 弁護人コン太（反対側）。子どもの理由の良さで判定する。勝ち負けは子ども名か「コン太」で）\n` : "";
    const text = `${soloNote}原告: ${names[0]} / 被告: ${names[1]}\n${call.args?.summary ?? ""}\n\n${record.map((r) => `${r.who}: ${r.text}`).join("\n")}`.slice(-6000);
    // どちらの遊び方も、点数で勝ち負けを決めて判事に伝える
    const soloWinner = duel ? (duel.result < 0 ? "draw" : names[duel.result]) : soloScore.player > soloScore.rival ? names[0] : soloScore.player < soloScore.rival ? "コン太" : "draw";
    let v = await api("/api/verdict", { record: text, names, evidence: evidence.map((e) => e.label), winner: soloWinner, points: duel ? duel.totals.join("対") : `${soloScore.player}対${soloScore.rival}` });
    if (duel) v = duelVerdict(v, names);
    let soloResult = null, penaltyImg = null;
    if (mode === "solo") {
      clearInterval(soloClock);
      $("feverClock").textContent = "";
      soloResult = soloScore.player > soloScore.rival ? "win" : soloScore.player < soloScore.rival ? "lose" : "draw";
      const perfect = soloResult === "win" && roundWins.player >= rounds && rounds >= 3;
      v.stamp = perfect ? "完全論破！" : { win: "勝訴！", lose: "敗訴…", draw: "引き分け" }[soloResult];
      v.who = soloResult === "win" ? "コン太" : soloResult === "lose" ? `${parties[0] ?? "あなた"}` : "二人";
      // 罰ゲームの絵は、判決を読んでいるあいだに作っておく（負けた方がやる。子どもが負けたら書記官がお手本）
      penaltyImg = api("/api/penalty-image", { id: v.punishment?.id, who: soloResult === "win" ? "rival" : "clerk" }).catch(() => null);
      api("/api/rival", { result: soloResult }).then((r) => (rivalInfo = { ...r, lastResult: soloResult })).catch(() => {});
    }
    if (robotOnly) {
      await robotVerdict(v, names, drum);
      live.mute?.(false);
      return reply(call, `裁判長がたった今、判決を読み上げて、罰ゲーム（${v.who}「${v.punishment?.text ?? v.sentence ?? ""}」）も終わった。書記官は判決をくり返さず、罰や仲直りができたかを名前を呼んで楽しく確かめてから「これにて閉廷！」と締める。`);
    }
    // 判決の声は、投票を見せているあいだに作っておく（前は投票が終わってから作っていて待たされた）
    const voiceP = api("/api/voice", { text: v.speech }).catch(() => null);
    await voteTime(v.panel ?? []);
    // 声が間に合わなければ待たずに文字で進む（テンポ優先）
    const voice = await Promise.race([voiceP, new Promise((r) => setTimeout(() => r(null), 3000))]);
    drum.stop();
    await sfx.cymbal(speaker.ctx);
    stamp(v.stamp ?? "和解");
    react("verdict");
    flash();
    onStage("judge", v.speech, { fresh: true });
    talk(true);
    note("裁判長タヌキ", v.speech);
    closeNote();
    if (voice) await (voice.mimeType?.includes("wav") ? speaker.playWav(voice.audio) : speaker.play(voice.audio));
    talk(false);
    motion("slam", 520);
    cue("verdict");
    await sfx.gavel(speaker.ctx);
    step("penalty");
    if (v.punishment?.id === "robot") setTimeout(() => cue("dance"), 4500); // ルーレットが止まるころ
    if (v.punishment) await punishmentTime(v.punishment, v.who, penaltyImg);
    if (mode === "solo") {
      await resultCard(soloResult, v);
      // 試合は終わり。書記官には「これにて閉廷！」だけ言わせて、Live を閉じる
      live.mute?.(false);
      reply(call, "試合は終わりました。日本語で『これにて閉廷！』とだけ言って、そのあとは何も話さない");
      await closeAfterSpeech(6000);
      return;
    }
    live.mute?.(false);
    reply(call, `裁判長がたった今、判決を読み上げた（書記官は判決をくり返さないこと）。罰ゲーム: ${v.who ?? ""}「${v.punishment?.text ?? v.sentence}」（画面でもう発表して、やり終えた）。書記官は、罰や仲直りが今できているかを名前を呼んで楽しく確かめてから「これにて閉廷！」と締める。`);
  } catch (e) {
    drum.stop();
    status(`判事が来られませんでした: ${e.message}`, true);
    live.mute?.(false);
    reply(call, "判事が不在。書記官が代わりに、二人に仲直りの握手をすすめて閉廷する。");
  } finally {
    judging = false;
    status(userClosed ? "閉廷しました" : "開廷中");
  }
}

// ドパガキ要素：ずっと鳴るビート・ヒートメーター・論破の点数とコンボ・観客のリアクション・最後の称号
let beat, heatVal = 0, points = 0, combo = 0, comboTimer, ronpaCount = 0, objectionCount = 0, evidenceCount = 0;
let fever = false;
// 盛り上がり（heat）はビートの速さだけに使う。画面のゲージは天秤（どちらが優勢か）に置きかえた（10/16「何でも増えればいいんだっけ？」）
let tempo = "calm";
function heat(add) {
  heatVal = Math.max(0, Math.min(100, heatVal + add));
  // 音楽は白熱してから（最初は無音で、ゆっくり話せるように 10/16）
  beat?.faster(80 + heatVal * 0.9);
  beat?.level(heatVal >= 60 ? 1 : heatVal >= 30 || arguing ? 0.5 : 0);
  const next = heatVal >= 60 ? "hot" : heatVal <= 25 ? "calm" : tempo;
  if (next !== tempo && live && !duel) {
    tempo = next;
    live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: tempo === "hot" ? "（議論が白熱してきました。テンポを上げて！速く短く熱く回してください）" : "（少し落ち着きました。ゆっくりやさしい進行に戻してください）" }] }], turnComplete: false } });
  }
}
setInterval(() => heatVal > 0 && !judging && heat(-1), 1500); // 何もなければ少しずつ冷める

// 天秤ゲージ：マイナスは原告側、プラスは被告側が優勢。発言のたびに AI が「どちらを強くしたか」を判定して動かす
let balanceVal = 0, ronpaBoost = false;
function swayBy(n) {
  if (!n) return;
  balanceVal = Math.max(-100, Math.min(100, balanceVal + n * 12 * (ronpaBoost ? 2 : 1)));
  ronpaBoost = false;
  $("balMark").style.left = `${50 + balanceVal / 2}%`;
  if (mode !== "solo" && Math.abs(balanceVal) >= 70) comebackTime(balanceVal < 0 ? parties[1] : parties[0]);
}
// 逆転チャンス：押されている側が反撃する時間（20秒・点数3倍）
async function comebackTime(loser) {
  if (fever) return;
  fever = true;
  $("balance").classList.add("chance");
  $("stage").classList.add("fever");
  shout("逆転チャンス！");
  speaker?.clip("crowd/ganbare.mp3", 0.6);
  react("ronpa");
  beat?.faster(170);
  live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（天秤が大きくかたむきました。押されているのは${loser}さん。「逆転チャンス！」と盛り上げ、${loser}さんに「そこ、ヘン！」か証拠品で反撃するよう、名前を呼んでうながしてください。今なら点数3倍です）` }] }], turnComplete: true } });
  let left = 20;
  await new Promise((done) => {
    const t = setInterval(() => {
      $("feverClock").textContent = left > 0 ? `逆転チャンス ${left}` : "";
      if (--left < 0) {
        clearInterval(t);
        done();
      }
    }, 1000);
  });
  fever = false;
  $("balance").classList.remove("chance");
  $("stage").classList.remove("fever");
  balanceVal = Math.sign(balanceVal) * 40;
  $("balMark").style.left = `${50 + balanceVal / 2}%`;
}
function bigScore(title, plus, total) {
  const el = document.createElement("div");
  el.className = "bigScore display";
  el.innerHTML = `<div>${esc(title)}</div><div class="plus">${esc(plus)}</div><div class="total">合計 ${esc(total)}pt</div>`;
  $("stage").append(el);
  $("score").classList.remove("bump");
  void $("score").offsetWidth;
  $("score").classList.add("bump");
  setTimeout(() => el.remove(), 2200);
}
function popAt(text, x = 50, y = 40) {
  const el = document.createElement("div");
  el.className = "pop display";
  el.textContent = text;
  el.style.left = `calc(${x}% - 60px)`;
  el.style.top = `${y}%`;
  $("stage").append(el);
  setTimeout(() => el.remove(), 1300);
}
function score(n, label) {
  combo++;
  clearTimeout(comboTimer);
  comboTimer = setTimeout(() => {
    combo = 0;
    $("combo").textContent = "";
  }, 20000);
  points += n * combo * (fever ? 3 : 1);
  $("pts").textContent = points;
  $("combo").textContent = combo > 1 ? `×${combo} COMBO` : "";
  const total = points;
  // 「そこ、ヘン！」などの叫びと重ならないよう、少しあとに出す
  setTimeout(() => bigScore(`${label}成功！`, `+${n * combo * (fever ? 3 : 1)}pt${combo > 1 ? `  ×${combo} COMBO` : ""}${fever ? "  FEVER×3" : ""}`, total), 1000);
  if (speaker) sfx.coin(speaker.ctx);
}
// 観客：声（public/crowd/）と、後ろを流れるテロップ
const CROWD = {
  statement: [["zawa", "ザワ…ザワ…"], ["maji", "まじで…？"], ["ee", "えーっ！？"]],
  ronpa: [["oo", "おおーっ！！"], ["ee", "えーーっ！？"]],
  objection: [["ee", "えーっ！？"], ["zawa", "ザワザワ…"]],
  verdict: [["yatta", "わーっ！やったー！"], ["oo", "おおーっ！"]],
  cheer: [["ganbare", "がんばれー！"]],
};
function crowd(kind) {
  const list = CROWD[kind] ?? CROWD.statement;
  const [clip, text] = list[Math.floor(Math.random() * list.length)];
  speaker?.clip(`crowd/${clip}.mp3`, kind === "statement" ? 0.3 : 0.5);
  for (let i = 0; i < 3; i++) {
    const t = document.createElement("div");
    t.className = "tel display";
    t.textContent = i === 0 ? text : ["ザワ…", "ザワ…", "ひそひそ…", "えー…", "なになに？"][Math.floor(Math.random() * 5)];
    t.style.top = `${12 + Math.random() * 50}%`;
    t.style.animationDelay = `${i * 0.5}s`;
    t.style.fontSize = `${1 + Math.random() * 0.8}rem`;
    $("stage").append(t);
    setTimeout(() => t.remove(), 7000);
  }
}
function react(kind = "statement") {
  if (kind === "statement" && heatVal < 50) return; // ふつうの発言では騒がない
  crowd(kind);
  jiggleSeats();
  const pool = { statement: ["😮", "🤔", "👀", "😂"], ronpa: ["🔥", "💥", "😱", "⚡"], objection: ["⚡", "😮"], verdict: ["🎉", "👏", "😂", "🎊"] }[kind];
  for (let i = 0; i < (kind === "statement" ? 3 : 8); i++) {
    const e = document.createElement("div");
    e.className = "emoji";
    e.textContent = pool[Math.floor(Math.random() * pool.length)];
    e.style.left = `${5 + Math.random() * 90}%`;
    e.style.animationDelay = `${Math.random() * 0.5}s`;
    $("stage").append(e);
    setTimeout(() => e.remove(), 2800);
  }
}
async function showTitle() {
  const t = ronpaCount >= 2 ? "論破王 👑" : objectionCount >= 2 ? "ツッコミ名人 ⚡" : evidenceCount ? "名探偵 🔍" : heatVal >= 80 ? "白熱バトラー 🔥" : "仲直りマスター 🤝";
  $("badge").textContent = t;
  $("title").classList.add("on");
  if (speaker) await sfx.fanfare(speaker.ctx);
  await new Promise((r) => setTimeout(r, 2500));
  $("title").classList.remove("on");
}

// 罰ゲーム：一覧をルーレットで回して、判事の選んだものに止める。時間つきなら数える
// ロボット版の判決と罰ゲーム。投票や絵は出さず、点数 → 勝ち → 罰ゲームを、声と顔だけで伝える
async function robotVerdict(v, names, drum) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), p = v.punishment;
  const text = spokenVerdict({ totals: duel.totals, result: duel.result, names, speech: v.speech });
  const penalty = p && spokenPenalty(v.who, p);
  const voices = [judgeVoice(text), p && judgeVoice(penalty)];
  robotShow(pointsShow(...duel.totals));
  await Promise.race([voices[0], wait(8000)]);
  drum.stop();
  robotFacing = duel.result < 0 ? -1 : duel.result; // 勝った子を向く
  robotShow(`w${duel.result < 0 ? 2 : duel.result}`);
  cue("verdict");
  await sfx.cymbal(speaker.ctx);
  note("裁判長タヌキ", v.speech);
  closeNote();
  await sayAs(voices[0], text, 0);
  await sfx.gavel(speaker.ctx);
  step("penalty");
  if (p) {
    evt("penalty", p.text);
    robotFacing = duel.result < 0 ? -1 : 1 - duel.result; // 罰ゲームをする子を向く
    robotShow(`r${Math.max(0, PUNISHMENTS.findIndex((x) => x.id === p.id))}`);
    for (let t = 0, gap = 45; t < SPIN_MS; t += gap, gap *= 1.08) {
      sfx.tick(speaker.ctx);
      await wait(gap);
    }
    await sfx.cymbal(speaker.ctx);
    await sayAs(voices[1], penalty, 4000);
    cue(p.id === "robot" ? "dance" : "round");
    for (let n = p.seconds; n > 0 && !userClosed; n--) {
      robotShow(`n${n}`);
      sfx.tick(speaker.ctx);
      await wait(1000);
    }
    if (!p.seconds) await wait(5000);
    await sfx.gavel(speaker.ctx);
  }
  robotShow(null);
  robotFacing = -1;
}

async function punishmentTime(p, who, imgPromise) {
  evt("penalty", p.text);
  $("rTitle").textContent = "罰ゲーム";
  $("rImg").innerHTML = "";
  $("rWho").textContent = who ? `${who} の罰ゲームは……` : "罰ゲームは……";
  $("rItem").classList.remove("done");
  $("count").textContent = "";
  $("roulette").classList.add("on");
  let delay = 45;
  for (let i = 0; i < 16; i++) {
    $("rItem").textContent = PUNISHMENTS[i % PUNISHMENTS.length].text;
    sfx.tick(speaker.ctx);
    await new Promise((r) => setTimeout(r, delay));
    delay *= 1.15;
  }
  $("rItem").textContent = p.text;
  $("rItem").classList.add("done");
  // 絵が間に合わなければ待たない（あとから出てきたら差しこむ）
  const showImg = (img) => img?.image && $("roulette").classList.contains("on") && ($("rImg").innerHTML = `<img src="data:image/jpeg;base64,${esc(img.image)}" alt="">`);
  const img = await Promise.race([imgPromise ?? Promise.resolve(null), new Promise((r) => setTimeout(() => r(null), 2000))]);
  if (img) showImg(img);
  else imgPromise?.then(showImg);
  await sfx.cymbal(speaker.ctx);
  await new Promise((r) => setTimeout(r, 1500));
  if (p.seconds) {
    for (let n = p.seconds; n > 0; n--) {
      $("count").textContent = n;
      sfx.tick(speaker.ctx);
      await new Promise((r) => setTimeout(r, 1000));
    }
    $("count").textContent = "おしまい！";
    await sfx.gavel(speaker.ctx);
    await new Promise((r) => setTimeout(r, 1200));
  }
  $("roulette").classList.remove("on");
}

// いまの状況：段取りのどこにいるか
const VERSUS_STEPS = [["open", "開廷"], ["r1", "言い分"], ["r2", "ツッコミ合戦"], ["r3", "決め手 ×2"], ["verdict", "判決"], ["penalty", "罰ゲーム"], ["closed", "閉廷"]];
const SOLO_STEPS = [["open", "開廷"], ["topic", "お題"], ["r1", "ラウンド1"], ["r2", "ラウンド2"], ["r3", "ラウンド3"], ["verdict", "判定"], ["penalty", "罰ゲーム"], ["closed", "閉廷"]];
let STEPS = SOLO_STEPS;
let stepNow = -1;
function step(id) {
  evt("step", id);
  const i = STEPS.findIndex(([k]) => k === id);
  if (i < stepNow) return; // 戻らない
  stepNow = i;
  $("objection").classList.toggle("glow", mode==="versus" && id==="r2");
  $("steps").innerHTML = STEPS.map(([, label], n) => `<span class="${n < i ? "done" : n === i ? "now" : ""}">${label}</span>`).join("");
}
step("open");

// 一時停止と再開：止めている間はマイクを送らず、声と音楽を止める
let paused = false;
function togglePause() {
  if (!live) return;
  paused = !paused;
  $("paused").classList.toggle("on", paused);
  $("pauseBtn").querySelector("span").textContent = paused ? "▶" : "Ⅱ";
  $("pauseBtn").title = paused ? "再開" : "一時停止";
  $("pauseBtn").setAttribute?.("aria-label",$("pauseBtn").title);
  $("pauseBtn").title = paused ? "再開" : "一時停止";
  $("pauseBtn").setAttribute("aria-label", $("pauseBtn").title);
  if (paused) {
    speaker?.stop();
    beat?.pause?.();
    talk(false);
    status("一時停止中");
  } else {
    status("開廷中");
    beat?.resume?.();
    live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: "（一時停止から再開しました。今どこまで進んでいたかを一言で言って、続きから進めてください）" }] }], turnComplete: true } });
  }
}

// ひとりで挑戦：子どもの番は、こちらで始めて終える（AI が途中で割り込まないように）。
// 終わるのは「以上」と言う／「以上！」ボタン／3.5秒だまる／時間切れ のどれか
let myTurn = false, turnTimer, quietSince = 0, spoke = false, turnLeft = 0;
// 書記官の声が流れ終わってから、子どもの番を始める（返事の生成は声より先に終わる）
let waiting = false;
const dbg = { tc: 0, wait: 0, begin: 0, skip: "" };
async function waitThenBegin() {
  dbg.wait++;
  if (waiting) return;
  waiting = true;
  for (let i = 0; i < 120 && speaker?.busy; i++) await new Promise((w) => setTimeout(w, 250));
  await new Promise((w) => setTimeout(w, 400));
  waiting = false;
  if (!judging && !paused && !speaker?.busy) beginTurn();
  else dbg.skip = `judging=${judging} paused=${paused} busy=${speaker?.busy}`;
}
function beginTurn() {
  dbg.begin++;
  if (myTurn || !live) return;
  myTurn = true;
  spoke = false;
  quietSince = 0;
  turnLeft = stepNow >= 3 ? 45 : 20;
  live.send({ realtimeInput: { activityStart: {} } });
  beat?.loud(false);
  clearInterval(turnTimer);
  turnTimer = setInterval(() => {
    $("feverClock").textContent = `あなたのターン ${turnLeft}`;
    if (--turnLeft < 0) endTurn();
  }, 1000);
}
function turnLevel(lvl) {
  if (lvl > 0.08) {
    spoke = true;
    quietSince = 0;
  } else if (spoke) {
    quietSince ||= Date.now();
    if (Date.now() - quietSince > 3500) endTurn();
  }
}
function endTurn() {
  if (!myTurn) return;
  myTurn = false;
  clearInterval(turnTimer);
  $("feverClock").textContent = "";
  $("turnBtn").style.display = "none";
  live?.send({ realtimeInput: { activityEnd: {} } });
}

// ふたりで対戦の3ラウンド勝負（採点は duel.js、待ち時間は pace.js）。1ラウンド＝原告と被告が1回ずつ、6手で判決へ
let duel = null, clerkSpoke = false, duelTimer, quietTimer, heardAt = -Infinity, voiceAt = -Infinity, busyAt = -Infinity;
const pace = new Pace();
const duelName = (i) => (parties[0] === parties[1] ? ["原告", "被告"][i] : parties[i]);
const cueClerk = (text) => live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（${text}）` }] }], turnComplete: true } });
function showDuelScore() {
  const [a, b] = duel.totals, label = duel.done ? "試合終了" : `ラウンド ${duel.round}/3　${duel.label}`;
  $("soloScore").dataset.lead = a === b ? "tie" : a > b ? "player" : "fox";
  $("soloScore").dataset.round = label;
  $("soloScore").style.setProperty?.("--lead", `${50 + Math.max(-42, Math.min(42, (a - b) / 2))}%`);
  $("soloScore").innerHTML = `<span class="me">${esc(duelName(0))} ${a}</span><span class="vs">–</span><span class="rival">${b} ${esc(duelName(1))}</span><small>${label}</small>`;
  balanceVal = Math.max(-100, Math.min(100, b - a));
  $("balMark").style.left = `${50 + balanceVal / 2}%`;
  step(`r${duel.round}`);
}
// 本人の名乗り → 書記官が呼びかけた人 → 次の番の人
function duelSide(text) {
  const self = selfNamedParty(text, parties);
  return self >= 0 ? self : lastCalled >= 0 ? lastCalled : duel.next;
}
// 「もう終わり」と数えたのに、口元を見ると本人がまだ話していた：直前の1手を取り消して、続きとつなげる
function duelUndo(seat) {
  const last = duel?.plays.at(-1);
  if (!last || last.side !== seat || last.skip || judged || judging) return;
  duel.plays.pop();
  duel.totals[seat] -= last.amount;
  heardTurn = last.line + heardTurn;
  lastCalled = seat;
  pace.begin(performance.now());
  showDuelScore();
  evt("undo", seat);
}
// 発言がひと区切りついたときに1手として数える。名前だけ・言いかけ・番ちがいは数えない
function duelPlay(text) {
  if (!duel || duel.done || judged || !text) return;
  const i = duelSide(text), name = possibleName(text);
  if (name && parties[i] === ["原告", "被告"][i] && name !== parties[1 - i]) {
    parties[i] = name;
    showParties();
    showDuelScore();
  }
  if (needsHelp(text)) return;
  const photo = evidence.find((e) => !e.used && e.side === i);
  const play = duel.submit(i, text, parties[i], !!photo);
  if (!play) return;
  if (photo && play.tags.some(([t]) => t === "証拠")) photo.used = true;
  lastCalled = -1; // 次の人が名前で呼ばれなくても、順番で席を決める
  pace.begin(performance.now());
  showCount(null);
  showDuelScore();
  evt("play", `${i} ${play.amount}`);
  const why = play.repeat ? "同じ理由は0点" : play.skip ? "パス" : play.tags.map(([t]) => t).join("・");
  const points = why ? `${duelName(i)}　${why}${play.amount ? ` +${play.amount}` : ""}` : `${duelName(i)}　理由を足すと得点！`;
  const next = !duel.done && { 2: "ラウンド2！ ツッコミ合戦", 4: "最終ラウンド！ 得点2倍" }[duel.plays.length];
  banner(next || points);
  roundBreak = robotOnly && !!next;
  if (next || duel.done) robotShow(pointsShow(...duel.totals), 3500);
  if (next) {
    cue("round");
    sfx.gavel(speaker.ctx);
  }
  if (duel.done) finishDuel();
}
function showCount(n) {
  const el = $("paceCount"), text = n ? String(n) : "";
  if ((el.textContent || "") === text) return;
  el.textContent = text;
  if (n) robotShow(`n${n}`, 1300);
  else if (robotFace.show?.startsWith("n")) robotShow(null);
  if (!n) return;
  cue("hurry"); // 1秒ごとに、コツ、コツ
  sfx.tick(speaker.ctx);
}
// 書記官に次の人を振ってもらう。ロボット版のラウンドの変わり目では、点数も声で言ってもらう
function nextTurn(before = "") {
  const score = roundBreak ? `ここまで${duelName(0)}さん${duel.totals[0]}点、${duelName(1)}さん${duel.totals[1]}点。まずこの点数を元気に読み上げてから、` : "";
  if (roundBreak) robotShow(pointsShow(...duel.totals), 4000);
  roundBreak = false;
  cueClerk(`${before}${score}ラウンド${duel.round}、${duelName(duel.next)}さんに${duel.label.replace(" ×2", "（得点2倍）")}を一言で聞いて`);
}
// だまっていても裁判を止めない。急かしすぎもしない（秒数は pace.js）
function quietCheck(now = performance.now()) {
  if (!duel || duel.done || paused || judging || judged || adjourned || npcTalking || speaker?.busy || $("cam").style.display === "block" || now < orderUntil) {
    if (speaker?.busy) busyAt = now;
    pace.hold(now);
    return showCount(null);
  }
  // 口がふたりとも止まっていると見えているときの音は、テレビや物音とみて数え直さない（言葉になったら別）
  const noise = stillSince !== null && now - stillSince > 1500;
  if (roundBreak) {
    // 書記官が受け終わったら、点数を読んでもらう
    pace.begin(now);
    if (!speakingTurn && now - Math.max(busyAt, heardAt) > 600) nextTurn();
    return;
  }
  if (now - Math.max(noise ? -Infinity : voiceAt, heardAt) < 1200 && pace.restart(now)) return showCount(null);
  if (isReply(heardTurn)) {
    // 話し終えたのに書記官が返事をしない
    pace.hold(now);
    showCount(null);
    if (now - Math.max(voiceAt, heardAt) < PACE.unanswered) return;
    const said = heardTurn;
    heardTurn = "";
    duelPlay(said);
    flyStatement(said);
    if (!duel.done) nextTurn();
    return;
  }
  if (mouthBusy && now - pace.turnAt < PACE.cap) return pace.hold(now); // 言いかけているかもしれない
  const event = pace.check(now), name = duelName(duel.next);
  if (event === "hint") {
    cue("hint");
    cueClerk(`${name}さんが考え中。答えは作らず、ヒントを一つだけ明るく言ってもう一度振って。ヒント案: ${duel.tip(duel.next)}`);
  } else if (event === "pass") {
    showCount(null);
    cue("pass");
    lastCalled = -1;
    heardTurn = "";
    duelPlay("パス");
    if (!duel.done) nextTurn(`${name}さんは時間切れでパス。責めずに明るく一言で流して、`);
  } else showCount(pace.count(now));
}
// 相手の番への割り込み：1回目は注意だけ、2回目からは番の子に10点（いちばん小さい得点）
function keepOrder(seat, count) {
  const now = performance.now(), turn = 1 - seat;
  orderUntil = now + 2000;
  voiceAt = -Infinity;
  ignoreHeardUntil = Date.now() + 1500; // 割り込んだ言葉の文字起こしは、少し遅れて届く
  if (!isReply(heardTurn)) heardTurn = "";
  cue("order");
  motion("slam", 520);
  sfx.gavel(speaker.ctx);
  shout("静粛に！");
  if (robotOnly) {
    robotShow("q", 2000);
    sayAs(quietVoice ?? Promise.resolve(null), "静粛に！", 0);
  }
  if (count > 1) {
    duel.totals[turn] += 10;
    showDuelScore();
    banner(`${duelName(turn)}　割り込まれて +10`);
  }
  const text = `（${duelName(seat)}さんが割り込んだので、裁判長が「静粛に！」と注意した。割り込んだ言葉には答えない。${duelName(turn)}さんの番のまま、続きを待つ。）${count > 1 && robotOnly ? `（${duelName(turn)}さんに10点入った）` : ""}`;
  if (live.hush) live.hush(text);
  else live.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: false } });
}
// 6手そろったら、書記官の声が終わるのを待って画面が判決を始める
function finishDuel() {
  clearTimeout(duelTimer);
  const gen = courtGen;
  const check = () => {
    if (gen !== courtGen || userClosed || judged || judging || !duel?.done) return;
    if (paused || speaker?.busy) return void (duelTimer = setTimeout(check, 150));
    judge({ name: "call_judge", args: {} });
  };
  duelTimer = setTimeout(check, 700);
}
// 判決の表示：勝ち負けは合計点、3つの枠はラウンドごとの点
function duelVerdict(v, names) {
  const winner = duel.result < 0 ? "draw" : names[duel.result];
  return {
    ...v,
    stamp: winner === "draw" ? "引き分け" : `${winner}の勝ち`,
    who: winner === "draw" ? "二人" : names[1 - duel.result],
    panel: [1, 2, 3].map((round) => {
      const [a, b] = [0, 1].map((i) => duel.plays.find((p) => p.round === round && p.side === i)?.amount ?? 0);
      return { title: round === 3 ? "最終ラウンド ×2" : `ラウンド${round}`, vote: a === b ? "draw" : names[a > b ? 0 : 1], reason: `${a} 対 ${b}` };
    }),
  };
}

// ひとりで挑戦の勝ち負け：議論タイムの発言ごとに判事が採点し、先に3ポイントで勝ち
let soloScore = { player: 0, rival: 0 };
let ronpaArmed = false;
let arguing = false, rounds = 0, best = { text: "", strength: -1 }, hints = [], soloClock, soloLeft = 180;
let rivalInfo = { level: 1, wins: 0, losses: 0, draws: 0 };
// バッジ：遊ぶたびに集まる（この端末に保存。消えても遊べる）
const BADGES = [
  { id: "first", icon: "🎤", name: "はじめての法廷", how: "1回あそぶ", ok: (g) => true },
  { id: "win", icon: "🏆", name: "はじめての勝訴", how: "コン太に勝つ", ok: (g) => g.win },
  { id: "perfect", icon: "💥", name: "完全論破", how: "3ラウンドぜんぶ勝つ", ok: (g) => g.perfect },
  { id: "example", icon: "📚", name: "具体例マスター", how: "具体例を3回入れる", ok: (g) => g.examples >= 3 },
  { id: "counter", icon: "🛡️", name: "反論キング", how: "コン太の反論に2回こたえる", ok: (g) => g.counters >= 2 },
  { id: "ronpa", icon: "🔫", name: "論破スナイパー", how: "「論破！」を決める", ok: (g) => g.ronpa > 0 },
  { id: "extra", icon: "⚡", name: "延長戦サバイバー", how: "異変の延長戦で勝つ", ok: (g) => g.win && g.extra },
  { id: "sudden", icon: "💀", name: "サドンデス勝利", how: "サドンデスで勝つ", ok: (g) => g.win && g.sudden },
  { id: "score20", icon: "🔥", name: "20点の壁", how: "1試合で20点とる", ok: (g) => g.score >= 20 },
  { id: "news", icon: "🗞️", name: "ニュース通", how: "いま話題のお題で勝つ", ok: (g) => g.win && g.news },
  { id: "both", icon: "🌈", name: "どっちも言える", how: "賛成と反対の両方で勝つ", ok: (g) => g.sidesWon.includes("賛成") && g.sidesWon.includes("反対") },
  { id: "lv5", icon: "👑", name: "コン太Lv5撃破", how: "Lv5のコン太に勝つ", ok: (g) => g.win && g.level >= 5 },
  { id: "share", icon: "📣", name: "挑戦状", how: "友だちに挑戦状を送る", ok: () => false },
];
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let startLevel = 1;
function earnBadges(result) {
  const have = store.get("ouchi.badges", []);
  const sidesWon = store.get("ouchi.sidesWon", []);
  if (result === "win" && !sidesWon.includes(side)) sidesWon.push(side);
  store.set("ouchi.sidesWon", sidesWon);
  const g = { win: result === "win", perfect: result === "win" && roundWins.player >= rounds && rounds >= 3, examples: breakdown.example, counters: breakdown.counter, ronpa: breakdown.ronpa, extra: extraRound, sudden: suddenDeath, score: soloScore.player, news: !!topic?.source, sidesWon, level: startLevel };
  const fresh = BADGES.filter((b) => !have.includes(b.id) && b.ok(g));
  store.set("ouchi.badges", [...have, ...fresh.map((b) => b.id)]);
  return fresh;
}
function showShelf() {
  const have = store.get("ouchi.badges", []);
  $("badgeShelf").textContent = "バッジ "+BADGES.filter(b=>have.includes(b.id)).length+"/"+BADGES.length;
  $("prizeList").innerHTML=BADGES.map(b=>`<div class="${have.includes(b.id)?"won":""}"><b>${esc(b.icon)} ${esc(b.name)}</b><small>${esc(b.how)}</small></div>`).join("");
}
showShelf();
function showSoloScore() {
  const label = gameOver ? "試合終了" : extraRound ? "⚡延長戦 ×2" : suddenDeath ? "サドンデス" : rounds >= 3 ? "試合終了" : rounds === 2 ? "最終ラウンド ×2" : `ラウンド ${rounds + 1}/3`;
  const gap = soloScore.player - soloScore.rival;
  $("soloScore").dataset.lead = !gap ? "tie" : gap > 0 ? "player" : "fox";
  $("soloScore").dataset.round = label;
  $("soloScore").style.setProperty?.("--lead", (50+Math.max(-42,Math.min(42,gap*4)))+"%");
  $("soloScore").innerHTML = `<span class="me">あなた ${soloScore.player}</span><span class="vs">–</span><span class="rival">${soloScore.rival} コン太</span><small>${label}　Lv.${esc(rivalInfo.level)}</small>`;
}
// 採点（10/16「勝敗は結構条件凝っていて欲しい」）
//  理由の強さ 0〜3（コン太は 3−強さ）／具体例 +1／コン太の反論に答えた +1／論破のあとに理由 +2／同じ理由の使い回し −1
//  最終ラウンドは2倍。3ラウンドとも上回れば「完全論破」。同点ならサドンデス（もう1ラウンド）
let breakdown = { reason: 0, example: 0, counter: 0, ronpa: 0, repeat: 0, final: 0, noreason: 0, through: 0 };
// コン太が直前のラウンドで言い返したか（r.line か 論破タイムのセリフ）。言い返されたのに答えないと「反論スルー」
let rebutted = false;
let roundWins = { player: 0, rival: 0 };
let suddenDeath = false;
// 異変ルーレット：僅差（2点以内）のとき、ときどき判決へのルーレットが狂って延長戦が1ラウンド増える（10/16 本人案）
let extraRound = false;
async function glitchRoulette() {
  $("rTitle").textContent = "運命のルーレット";
  $("rImg").innerHTML = "";
  $("count").textContent = "";
  $("rWho").textContent = "いよいよ判決へ……";
  $("rItem").classList.remove("done");
  $("roulette").classList.add("on");
  let delay = 60;
  for (let i = 0; i < 18; i++) {
    $("rItem").textContent = i % 2 ? "⚖️ 判決へ" : "？？？";
    sfx.tick(speaker.ctx);
    await new Promise((r) => setTimeout(r, delay));
    delay *= 1.13;
  }
  // 止まりかけて……異変
  $("stage").classList.add("glitch");
  $("rWho").textContent = "……！？ ルーレットに異変！";
  speaker?.clip("crowd/zawa.mp3", 0.6);
  for (let i = 0; i < 10; i++) {
    $("rItem").textContent = ["⚖️ 判決へ", "⚡ 延長戦", "⚖️ 判", "⚡ 延"][i % 4];
    await new Promise((r) => setTimeout(r, 90));
  }
  $("rItem").textContent = "⚡ 延長戦 ⚡";
  $("rItem").classList.add("done");
  await sfx.objection(speaker.ctx);
  await new Promise((r) => setTimeout(r, 1600));
  $("stage").classList.remove("glitch");
  $("roulette").classList.remove("on");
}
let gameOver = false;
async function soloPoint(r, statement) {
  if (judged || !arguing || !r.isArg) return; // 名前や返事は数えない
  const last = suddenDeath || extraRound || rounds === 2; // 最終ラウンド（またはサドンデス・延長戦）
  const mult = last ? 2 : 1;
  const st = Math.max(0, Math.min(3, r.strength ?? 0));
  const parts = [];
  let me = 0, rival = 0;
  // 理由の無い主張・お題と関係ない話には点をやらない（10/21「ちゃんと回答しなくても勝てちゃう」）
  if (!r.ontopic || !r.reason) {
    rival = !r.ontopic ? 3 : 2;
    parts.push(!r.ontopic ? "お題と関係ない：コン太+3" : "理由なし：コン太+2");
    if (!r.reason) breakdown.noreason += 1;
  } else {
    me = st;
    rival = 3 - st;
    parts.push(`理由+${st}`);
    breakdown.reason += st * mult;
    if (r.example) {
      me += 1;
      parts.push("具体例+1");
      breakdown.example += mult;
    }
    if (r.countered) {
      me += 1;
      parts.push("反論に答えた+1");
      breakdown.counter += mult;
    }
    if (ronpaArmed && st >= 2) {
      me += 2;
      parts.push("論破成功+2");
      breakdown.ronpa += 2 * mult;
    }
    if (r.repeat) {
      me -= 1;
      parts.push("使い回し−1");
      breakdown.repeat -= mult;
    }
  }
  ronpaArmed = false;
  const wasRebutted = rebutted;
  if (wasRebutted && !r.countered) {
    rival += 1;
    parts.push("反論スルー：コン太+1");
    breakdown.through += 1;
  }
  rebutted = false;
  me = Math.max(0, me) * mult;
  rival = rival * mult;
  if (last) {
    parts.push("最終ラウンド×2");
    breakdown.final += 1;
  }
  soloScore.player += me;
  soloScore.rival += rival;
  rounds++;
  if (me > rival) roundWins.player++;
  else if (rival > me) roundWins.rival++;
  if (st > best.strength) best = { text: statement, strength: st };
  if (r.hint) hints.push(r.hint);
  showSoloScore();
  const mine = me >= rival;
  shout(mine ? `+${me}pt！` : `コン太 +${rival}pt…`);
  popAt(parts.join("  "), 50, 30);
  speaker?.clip(mine ? "crowd/oo.mp3" : "crowd/ee.mp3", 0.5);
  if (mine) score(me * 10, "主張");
  heat(mine ? 20 : 12);
  // 終わりの判定：3ラウンド（同点ならサドンデス）
  let end = "";
  if (rounds >= 3 && !suddenDeath && soloScore.player === soloScore.rival) {
    suddenDeath = true;
    showSoloScore();
    end = "同点！サドンデスに突入。次の1ラウンドで勝った方の勝ち、得点は2倍。「サドンデス！」と叫んで、最後のラウンドへ。";
    shout("サドンデス！");
  } else if (rounds === 3 && !extraRound && Math.abs(soloScore.player - soloScore.rival) <= 2 && Math.random() < 0.5) {
    extraRound = true;
    await glitchRoulette();
    shout("延長戦！");
    showSoloScore();
    end = "異変発生！判決のルーレットが狂って、延長戦が1ラウンド増えた！「異変発生！延長戦だ！」と叫んで、点差を言ってから延長ラウンド（得点2倍）へ。";
  } else if (rounds >= 3) {
    end = "試合終了！「勝負あり！」とだけ言ってください（判決はこちらで始めます）。";
    shout("勝負あり！");
    gameOver = true;
    showSoloScore();
    clearInterval(soloClock);
    $("feverClock").textContent = "";
    setTimeout(() => judge({ name: "call_judge", id: null, args: {} }), 1500);
  }
  step(end.startsWith("試合終了") ? "verdict" : `r${Math.min(rounds + 1, 3)}`);
  // 次のラウンドの前に：（よかったらポン子がほめる）→ コン太の反論を箱に出す → 書記官が言い直して子どもに聞く
  // 論破タイム（流れる文を撃つ）は使わない（10/22「反論のところよくわからなかった」「自分の声が後回し」）
  const gap = soloScore.player - soloScore.rival;
  const stakes = gap===0 ? "同点！ 次のひと言が勝負だ！" : gap>0 ? gap+"点リード！ 守り切れるか？" : -gap+"点差！ 逆転を狙え！";
  const nextCue = rounds===2 ? `「最終ラウンド！ 得点２倍！ ${stakes}」` : "「ラウンド２！」";
  live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（ラウンド${rounds}の採点: 子ども+${me}（${parts.join("・")}）、コン太+${rival}。合計 あなた${soloScore.player} - ${soloScore.rival}コン太。理由「${r.why}」。${end || "実況は1文だけ。このあとコン太の反論が画面に出るので、知らせが来るまで黙って待つ。"}）` }] }], turnComplete: true } });
  if (end) return;
  await waitClerk();
  // 反論の文：opponent の r.line があればそれ（速さ優先）。無ければ /api/debate の1行目。どちらも無ければ決まり文句
  let said = String(r.line ?? "").replace(/^(?:そこ[、, ]?(?:ヘン|へん|変)|異議あり)[！!]?/, "").trim();
  if (said.length<10 && bullets.length) {
    const d = await api("/api/debate", { topic: topic?.motion, side, statement, bullets, level: rivalInfo.level }).catch(() => null);
    said = String(d?.lines?.[0]?.text ?? "").trim();
  }

  const point = String(statement).replace(/[「」\n]/g,"").slice(0,42);
  const otherView = String(side==="賛成"?topic?.con||"":topic?.pro||"").trim();
  const fallback = otherView && rounds===1 ? otherView+"　その点はどう考える？" : rounds===1
    ? "「"+point+"」とは逆の結果になる場面でも、同じやり方でいいの？"
    : "「"+point+"」で困る人がいたら、どんな条件をつける？";
  const rebuttal = said.length>=10 && !/^(それはどうかな|反対だ|納得できない)[！。？!]*$/.test(said) ? said : fallback;
  rebutted=true;
  if (me > rival) await npcSay("lawyerP", pick(["nice", "sugoi"]));
  // 箱の文字は、子どもが話し始めるまで書記官の言葉で上書きしない
  boxHold = true;
  await npcSay("lawyerD", pick(["doukana", "chotto"]), rebuttal);
  const name = parties[0] || "チャレンジャー";
  live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（コン太の反論は『${rebuttal}』。直前の主張「${point}」の理由を一つ取り上げ、${rounds===1?"その理由が成り立たない身近な反例":"前の反論と違う観点で、別の案の方がよくなる具体的な条件"}を一つ示す。単なる否定や架空の統計を避け、反論を短い二文以内で伝えてから、『${name}さん、どう返す？』と聞き、${nextCue}と言う。言い終わったら黙って子どもを待つ）` }] }], turnComplete: true } });
}
// 司会が話し終わるまで待つ（最長10秒）
async function waitClerk() {
  await new Promise((r) => setTimeout(r, 1200));
  for (let i = 0; i < 50 && speaker?.busy; i++) await new Promise((r) => setTimeout(r, 200));
}

// 証拠品＝ヒントカード：AIが開廷前に作っておく。試合中もお題の下に出して、話すときのヒントにする（10/16 本人案）
function showHintCards() {
  $("hintCards")?.remove();
  if (!bullets.length || mode !== "solo") return;
  const row = document.createElement("div");
  row.id = "hintCards";
  // 名前だけの小さいチップ（説明は title）
  row.innerHTML = bullets.map((b, i) => `<button type="button" class="hc" data-i="${i}" title="${esc(b.text)}"><b>${esc(b.name)}</b></button>`).join("");
  $("topicCard").append(row);
  // 押せる（10/21「カードをクリックしても押せない」）。論破タイム中は、舞台の証拠カードを選んだのと同じになる
  row.querySelectorAll(".hc").forEach((el) => (el.onclick = () => {
    if (!$("kotodama").classList.contains("on")) {
      el.classList.remove("nudge");
      void el.offsetWidth;
      el.classList.add("nudge");
      return;
    }
    selBullet = Number(el.dataset.i);
    if (speaker) sfx.tick(speaker.ctx);
    drawCylinder(true);
  }));
}
// ── 論破タイム（法廷バトル風の反論シーン） ──
// 相手のセリフが流れる → 黄色いウィークポイントのうち本物を、合う証拠カードで撃ち抜くと「論破」
let bullets = [], selBullet = 0;
function drawCylinder(on) {
  $("kotodama").innerHTML = bullets.map((b, i) => `<button class="kd ${i === selBullet ? "sel" : ""}" data-i="${i}"><b>${esc(b.name)}</b><small>${esc(b.text)}</small></button>`).join("");
  $("kotodama").classList.toggle("on", on);
  $("kotodama").querySelectorAll(".kd").forEach((el) => (el.onclick = () => {
    selBullet = Number(el.dataset.i);
    sfx.tick(speaker.ctx);
    drawCylinder(true);
  }));
  // お題の下の証拠カードも、選択の表示をそろえる（論破タイムのあいだだけ）
  document.querySelectorAll("#hintCards .hc").forEach((el) => el.classList.toggle("sel", on && Number(el.dataset.i) === selBullet));
}
async function nonstopDebate(d) {
  evt("debate", d.lines[0]?.text);
  selBullet = 0;
  $("stage").classList.add("debate");
  await banner("論破タイム 開始！");
  drawCylinder(true);
  npcSay("lawyerD", pick(["chigau", "doukana"]), d.lines[0].text).then(() => onStage("lawyerD", "証拠カードを選んで、黄色いウィークポイントを撃ち抜け！", { fresh: true }));
  heat(25);
  let done, missed = 0;
  const finish = new Promise((r) => (done = r));
  const els = d.lines.map((l, i) => {
    const el = document.createElement("div");
    el.className = `nsd display ${i ? "from-left" : ""}`;
    el.style.top = `${22 + i * 26}%`;
    el.style.animationDelay = `${i * 2.2}s`;
    const safe = (x) => x.replace(/[<>&]/g, "");
    const t = safe(l.text), w = safe(l.weak);
    el.innerHTML = `<small>${i ? "観客" : "コン太"}</small>${t.replace(w, `<b class="wp">${w}</b>`)}`;
    el.querySelector(".wp")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (i !== d.answer.line) {
        // 外れ：撃っても跳ね返される
        missed++;
        el.classList.add("deflect");
        setTimeout(() => el.classList.remove("deflect"), 500);
        sfx.tick(speaker.ctx);
        popAt("跳ね返された！", 50, 40);
        if (missed >= 2) done(null);
        return;
      }
      done({ el, line: l, full: selBullet === d.answer.bullet });
    });
    $("stage").append(el);
    return el;
  });
  const timer = setTimeout(() => done(null), 16000);
  const hit = await finish;
  clearTimeout(timer);
  drawCylinder(false);
  let out = { hit: false };
  if (hit) {
    const pts = hit.full ? 3 : 1;
    soloScore.player += pts;
    breakdown.ronpa += pts;
    ronpaCount++;
    showSoloScore();
    await cutIn("そこ、おかしいよ！");
    hit.el.classList.add("hit");
    await breakGlass();
    score(pts * 100, "論破");
    out = { hit: true, full: hit.full, pts, weak: hit.line.weak, bullet: bullets[selBullet]?.name ?? "" };
  } else {
    popAt("論破ならず……", 50, 40);
    speaker?.clip("crowd/ee.mp3", 0.5);
  }
  els.forEach((el) => setTimeout(() => el.remove(), 700));
  $("stage").classList.remove("debate");
  return out;
}
// 「そこ、おかしいよ！」の斜めの帯
async function cutIn(word) {
  evt("cutin", word);
  const el = $("cutin");
  el.querySelector("span").textContent = word;
  el.classList.remove("on");
  void el.offsetWidth;
  el.classList.add("on");
  speedLines();
  flash();
  await sfx.objection(speaker.ctx);
  await new Promise((r) => setTimeout(r, 900));
}
// 論破のガラスが割れる演出
async function breakGlass() {
  const g = $("glass");
  g.innerHTML = Array.from({ length: 14 }, () => {
    const x = Math.random() * 100, y = Math.random() * 100;
    const pts = Array.from({ length: 3 }, () => `${x + (Math.random() - 0.5) * 50}% ${y + (Math.random() - 0.5) * 50}%`).join(",");
    return `<i style="clip-path: polygon(${pts}); --dx: ${(Math.random() - 0.5) * 140}%; --dy: ${(Math.random() - 0.3) * 140}%; --r: ${(Math.random() - 0.5) * 540}deg"></i>`;
  }).join("") + `<b class="display">論破！</b>`;
  g.classList.remove("on");
  void g.offsetWidth;
  g.classList.add("on");
  sfx.glass(speaker.ctx);
  speaker?.clip("crowd/oo.mp3", 0.6);
  react("ronpa");
  heat(30);
  await new Promise((r) => setTimeout(r, 1600));
  g.classList.remove("on");
}
// 3分の持ち時間（議論が始まってから）。切れたら勝負あり
function startSoloClock() {
  clearInterval(soloClock);
  soloLeft = 180;
  soloClock = setInterval(() => {
    if (paused || npcTalking) return;
    soloLeft--;
    $("feverClock").textContent = `のこり ${Math.floor(soloLeft / 60)}:${String(soloLeft % 60).padStart(2, "0")}`;
    if (soloLeft <= 0) {
      clearInterval(soloClock);
      if (!judged) {
        live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: "（3分たちました！時間切れ。「勝負あり！」とだけ言ってください）" }] }], turnComplete: true } });
        shout("時間切れ！");
        gameOver = true;
        setTimeout(() => judge({ name: "call_judge", id: null, args: {} }), 3500);
      }
    }
  }, 1000);
}
// コーチ・ポン子のひとこと（画面の右下に出す）
function coach(text) {
  $("coach").innerHTML = `<img src="img/ponko.png" alt=""><div><b>コーチ ポン子</b><span class="ct"></span></div>`;
  $("coach").querySelector(".ct").textContent = String(text ?? "");
  $("coach").classList.remove("on");
  void $("coach").offsetWidth;
  $("coach").classList.add("on");
}

// 段の掲示：議論タイム・証拠品タイム
function banner(text) {
  evt("banner", text);
  $("banner").textContent = text;
  $("banner").classList.remove("on");
  void $("banner").offsetWidth;
  $("banner").classList.add("on");
  speaker?.clip("crowd/zawa.mp3", 0.5);
  return new Promise((r) => setTimeout(r, 1400));
}
let shownPhase = "";
function phase(kind) {
  // ひとりで挑戦では出さない（書記官が反論を言い直すと「議論タイム！ 「そこ、ヘン！」で参加」が出てしまう 10/22）
  if (mode === "solo" || duel || shownPhase === kind) return;
  shownPhase = kind;
  const text = { debate: "議論タイム！ 「そこ、ヘン！」で参加", evidence: "証拠品タイム！ 見せてみよう" }[kind];
  $("banner").textContent = text;
  $("banner").classList.remove("on");
  void $("banner").offsetWidth;
  $("banner").classList.add("on");
  $("evidenceBtn").classList.toggle("glow", kind === "evidence");
  $("ronpa").classList.toggle("glow", kind === "debate");
  heat(10);
  speaker?.clip("crowd/oo.mp3", 0.4);
  if (speaker) sfx.objection(speaker.ctx);
}

// 閉廷！：叫び＋木槌3回＋紙吹雪
let adjourned = false;
async function adjourn() {
  if (adjourned) return;
  adjourned = true;
  closeEyes();
  closeAfterSpeech(6000); // 「これにて閉廷」を言い終えたら、マイクと Live を閉じる（ふたりで対戦も）
  step("closed");
  shout("閉廷！");
  for (let i = 0; i < 60; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = ["#ff2d8a", "#ffd23f", "#8b3dff", "#fff"][i % 4];
    c.style.animationDelay = `${Math.random() * 0.8}s`;
    $("stage").append(c);
    setTimeout(() => c.remove(), 3600);
  }
  if (speaker) for (let i = 0; i < 3; i++) await sfx.gavel(speaker.ctx);
  beat?.stop();
  react("verdict");
  await showTitle();
}

// 結果カード（ひとりで挑戦）：お題・勝ち負け・スコア・いちばん良かった一言・コーチの総評・コン太の一言
async function resultCard(result, v) {
  evt("result", result);
  const rv = rivalInfo;
  const newBadges = earnBadges(result);
  // 試合の記録をこの端末に残す（タイトルの「これまでの試合」に出る）
  const hist = store.get("ouchi.history", []);
  hist.unshift({ at: Date.now(), topic: topic?.motion ?? "", side, result, me: soloScore.player, rival: soloScore.rival, best: best.text });
  store.set("ouchi.history", hist.slice(0, 50));
  const rivalLine = result === "win" ? `くっ…次は負けないぞ！（コン太 Lv${Math.min(5, (rv.level ?? 1))} にパワーアップ）` : result === "lose" ? "ふふん、ぼくの勝ち！でもいい勝負だったよ" : "引き分けか…次こそ決着をつけよう！";
  const title = v?.stamp ?? { win: "勝訴！", lose: "敗訴…", draw: "引き分け" }[result];
  // 友だちの挑戦状から来た人には、相手の点とくらべる
  const vsFriend = challenge && challenge.topic === topic?.motion ? `<div class="rf display">挑戦状の ${challenge.score}点 → あなた ${soloScore.player}点：${soloScore.player > challenge.score ? "🎉 超えた！" : soloScore.player === challenge.score ? "🤝 同点！" : "💧 あと少し！"}</div>` : "";
  // 結果カードは大事なものだけ。くわしくは開いたときだけ（10/16「ごちゃついてわかりにくい」）
  $("result").innerHTML = `<div class="card">
    <div class="rt display">${esc(title)}</div>
    <div class="rs display">あなた ${soloScore.player} - ${soloScore.rival} コン太</div>
    ${vsFriend}
    ${newBadges.length ? `<div class="nb display">NEW バッジ！ ${newBadges.map((b) => `${esc(b.icon)} ${esc(b.name)}`).join("　")}</div>` : ""}
    <div class="rc"><img src="img/konta.png" alt=""><span>${rivalLine}</span></div>
    <div class="rbtns"><button id="shareX" class="display"><span>📣 友だちに挑戦状を送る</span></button><button id="again" class="display gold"><span>もう一回！</span></button></div>
    <div id="shareNote" class="rq"></div>
    <details class="more"><summary>くわしく見る（内訳・作戦メモ・名言）</summary>
      <div class="rq">お題：${esc(topic?.motion)}（あなたは${esc(side)}）</div>
      <div class="rq">内訳：理由 ${breakdown.reason}｜具体例 ${breakdown.example}｜反論に答えた ${breakdown.counter}｜使い回し ${breakdown.repeat}｜理由なし ${breakdown.noreason ?? 0}回｜反論スルー ${breakdown.through ?? 0}回｜ラウンド勝ち ${roundWins.player}/${rounds}${suddenDeath ? "｜サドンデス" : ""}${extraRound ? "｜延長戦" : ""}</div>
      <div class="rb"><b>きょうの名言</b>「${esc(best.text || "（また次回！）")}」</div>
      <div class="rc"><img src="img/ponko.png" alt=""><span><b>ポン子の作戦メモ（次はこうすると強いよ）</b>${hints.length ? hints.slice(-2).map((h) => `・${esc(h)}`).join("<br>") : "考えを自分の言葉で言えたのがすごい！"}</span></div>
      <div class="rp">通算 ${rv.wins ?? 0}勝 ${rv.losses ?? 0}敗</div>
      <button id="saveLog" class="mini">💾 記録を保存</button>
    </details>
    <button id="resultClose" class="mini">とじる</button></div>`;
  $("result").classList.add("on");
  sfx.fanfare(speaker.ctx);
  $("resultClose").onclick = () => $("result").classList.remove("on");
  $("again").onclick = () => {
    $("result").classList.remove("on");
    closeCourt(true);
  };
  // 記録を文字のファイルで保存（お題・点数・会話の全文）
  $("saveLog").onclick = () => {
    const d = new Date();
    const head = `おうち裁判の記録 ${d.toLocaleString("ja-JP")}\nお題：${topic?.motion ?? ""}（${side}）\n結果：${{ win: "勝訴", lose: "敗訴", draw: "引き分け" }[result]} あなた ${soloScore.player} - ${soloScore.rival} コン太\nきょうの名言：${best.text}\n\n`;
    download(new Blob([head + record.map((x) => `${x.who}: ${x.text}`).join("\n")], { type: "text/plain" }), `おうち裁判_${d.toISOString().slice(0, 10)}.txt`);
  };
  // 挑戦状：結果の画像＋同じお題で遊べるリンク。投稿するかは本人が決める（画面を開くだけ）。名前や名言は入れない
  $("shareX").onclick = async () => {
    const url = `${location.origin}/?t=${encodeURIComponent(topic?.motion ?? "")}&c=${soloScore.player}`;
    const text = `【おうち裁判 挑戦状】\nお題「${topic?.motion ?? ""}」\nわたしは【${side}】派で、AIライバルのコン太に ${soloScore.player}-${soloScore.rival} で${title}\nこの${soloScore.player}点、超えられる？ あなたはどっち派？\n#おうち裁判`;
    const png = await shareImage(title, url);
    const file = png && new File([png], "ouchi-court.png", { type: "image/png" });
    earnShareBadge();
    // スマホ：共有メニューで画像つきで送れる
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: `${text}\n${url}` });
        return;
      } catch {}
    }
    // パソコン：画像を保存し、文もコピーして、X の投稿画面を開く（画像は貼り付けてもらう）
    if (png) download(png, "おうち裁判_挑戦状.png");
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
    } catch {}
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, "_blank");
    $("shareNote").textContent = "挑戦状の画像を保存して、文もコピーしました。Xの投稿画面に画像を貼ってね。";
  };
  await new Promise((r) => setTimeout(r, 1200));
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// 挑戦状の画像（1200×630。Xのカードの大きさ）。法廷バトル風：集中線・太い縁取りの文字・キャラの切り抜き
async function shareImage(title, url) {
  try {
    // 文字ごとにフォントの分割ファイルが読まれるので、使う文字を全部渡して読み込む（「完」だけ別の字体になった）
    const used = `おうち裁判 挑戦状${title}あなた0123456789-コン太お題「」${topic?.motion ?? ""}【】${side}派の点、超えられる？`;
    await Promise.all([30, 40, 54, 150].map((px) => document.fonts.load(`${px}px "Dela Gothic One"`, used)));
    const W = 1200, H = 630;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const font = (px) => `${px}px "Dela Gothic One", sans-serif`;
    const outline = (t, x, y, px, fill, { stroke = "#000", shadow = null, align = "left" } = {}) => {
      g.font = font(px);
      g.textAlign = align;
      g.lineJoin = "round";
      if (shadow) {
        g.lineWidth = px / 5;
        g.strokeStyle = shadow;
        g.strokeText(t, x + px / 14, y + px / 14);
        g.fillStyle = shadow;
        g.fillText(t, x + px / 14, y + px / 14);
      }
      g.lineWidth = px / 6;
      g.strokeStyle = stroke;
      g.strokeText(t, x, y);
      g.fillStyle = fill;
      g.fillText(t, x, y);
    };
    // 背景：黒地にピンクの集中線（左の見出しから広がる）
    g.fillStyle = "#120717";
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(380, 250);
    for (let i = 0; i < 48; i++) {
      g.rotate((Math.PI * 2) / 48);
      g.fillStyle = i % 2 ? "rgba(255,79,163,.28)" : "rgba(138,63,252,.18)";
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(1400, -40);
      g.lineTo(1400, 40);
      g.fill();
    }
    g.restore();
    const glow = g.createRadialGradient(380, 250, 20, 380, 250, 420);
    glow.addColorStop(0, "rgba(255,79,163,.55)");
    glow.addColorStop(1, "rgba(18,7,23,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    // 右：コン太（ピンクの光を背負う）
    const kon = await new Promise((r) => {
      const i = new Image();
      i.onload = () => r(i);
      i.onerror = () => r(null);
      i.src = "img/konta.png";
    });
    if (kon) {
      g.save();
      g.shadowColor = "#ff4fa3";
      g.shadowBlur = 40;
      g.drawImage(kon, 790, 90, 420, 420);
      g.restore();
    }
    // 左上：小さな看板
    g.fillStyle = "#ff4fa3";
    g.beginPath();
    g.moveTo(40, 30);
    g.lineTo(430, 30);
    g.lineTo(410, 92);
    g.lineTo(20, 92);
    g.fill();
    outline("おうち裁判 挑戦状", 48, 78, 40, "#fff", { stroke: "#000" });
    // 中央：判決の文字（大きく・斜め）
    g.save();
    g.translate(400, 270);
    g.rotate(-0.1);
    // 長い判決（完全論破！など）は幅に合わせて小さくする
    let px = 150;
    g.font = font(px);
    while (px > 70 && g.measureText(title).width > 640) g.font = font((px -= 6));
    outline(title, 0, 0, px, "#fff", { shadow: "#ff4fa3", align: "center" });
    g.restore();
    // 下：黒い斜めの帯に点数とお題
    g.fillStyle = "#000";
    g.beginPath();
    g.moveTo(0, 400);
    g.lineTo(W, 360);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    g.fillStyle = "#ff4fa3";
    g.fillRect(0, 396, W, 6);
    outline(`あなた ${soloScore.player} - ${soloScore.rival} コン太`, 50, 470, 54, "#fff", { stroke: "#000" });
    g.font = font(30);
    g.textAlign = "left";
    g.fillStyle = "#ffd23f";
    const t = `お題「${topic?.motion ?? ""}」`;
    g.fillText(t.length > 30 ? `${t.slice(0, 29)}…」` : t, 50, 530);
    g.fillStyle = "#fff";
    g.fillText(`【${side}】派の ${soloScore.player}点、超えられる？`, 50, 580);
    g.font = "22px sans-serif";
    g.textAlign = "right";
    g.fillStyle = "#c9b8e0";
    g.fillText(url.replace(/^https?:\/\//, "").split("?")[0], W - 30, H - 24);
    return await new Promise((r) => c.toBlob(r, "image/png"));
  } catch {
    return null;
  }
}
// 挑戦状のリンク（?t=お題&c=点数）から来た人
const challenge = (() => {
  const q = new URLSearchParams(location.search);
  const sc = Number(q.get("c"));
  return q.get("t") && Number.isFinite(sc) && q.has("c") ? { topic: q.get("t").slice(0, 40), score: sc } : null;
})();
if (challenge) {
  const el = document.createElement("div");
  el.className = "challenge display";
  el.textContent = `📣 挑戦状がとどいた！「${challenge.topic}」で ${challenge.score}点。超えられる？`;
  $("challengeBox").append(el);
}
function earnShareBadge() {
  const have = store.get("ouchi.badges", []);
  if (!have.includes("share")) store.set("ouchi.badges", [...have, "share"]);
}
// 投票タイム：3人の判事の票をスロットで回して、1つずつ止める
async function voteTime(panel) {
  evt("vote", panel.map((p) => p.vote).join("/"));
  $("reels").innerHTML = panel.map((p, i) => `<div class="reel spin" id="reel${i}"><small>${esc(p.title)}</small><div class="val display">？？？</div><div class="why"></div></div>`).join("");
  $("vote").classList.add("on");
  const names = [...new Set(panel.map((p) => p.vote))];
  const spinners = panel.map((_, i) => setInterval(() => {
    const el = document.querySelector(`#reel${i} .val`);
    if (el) el.textContent = [...names, "和解"][Math.floor(Math.random() * (names.length + 1))].replace("draw", "和解");
  }, 90));
  await new Promise((r) => setTimeout(r, 800));
  for (const [i, p] of panel.entries()) {
    clearInterval(spinners[i]);
    const reel = $(`reel${i}`);
    reel.classList.remove("spin");
    reel.querySelector(".val").textContent = p.vote === "draw" ? "和解" : `${p.vote}の勝ち`;
    reel.querySelector(".why").textContent = p.reason;
    sfx.tick(speaker.ctx);
    await new Promise((r) => setTimeout(r, 450));
  }
  await sfx.gavel(speaker.ctx);
  await new Promise((r) => setTimeout(r, 700));
  $("vote").classList.remove("on");
}

// 調査官ホーの出番：調べるか、再現イラストを作って、証拠品ファイルに入れる
let investigations = 0;
async function investigateCall(call) {
  if (++investigations > 2) {
    live.toolResponse([{ id: call.id, name: call.name, response: { result: "調査官ホーは今日はもう出番を使い切った（1回の裁判で2回まで）。書記官は二人の言い分で進める。" } }]);
    return;
  }
  const { query = "", mode = "search" } = call.args ?? {};
  onStage("detective", mode === "illustrate" ? `再現イラストを作成中…「${query}」` : `調査中…「${query}」`, { fresh: true });
  shout("調査開始！");
  heat(10);
  try {
    const r = await api("/api/investigate", { query, mode });
    const label = `証拠品${evidence.length + 1}：${r.caption}`;
    const card = document.createElement("div");
    card.className = "ev";
    if (r.image) {
      const url = `data:image/jpeg;base64,${r.image}`;
      card.innerHTML = `<img src="${esc(url)}" alt=""><div>${esc(label)}</div>`;
      evidence.push({ label, dataUrl: url });
      live.send({ realtimeInput: { video: { data: r.image, mimeType: "image/jpeg" } } });
    } else {
      card.innerHTML = `<div style="padding:6px;text-align:left;font-size:.68rem">🔍 ${esc(r.finding)}${r.sources?.length && safeUrl(r.sources[0].url) ? `<br><a href="${esc(safeUrl(r.sources[0].url))}" target="_blank" rel="noopener noreferrer" style="color:#ffd23f">出典：${esc(r.sources[0].title)}</a>` : ""}</div><div>${esc(label)}</div>`;
      evidence.push({ label: `${label}（${r.finding}）` });
    }
    $("evidence").append(card);
    showEvidence(card);
    evidenceCount++;
    if (!duel) score(80, "証拠");
    shout("証拠品、発見！");
    onStage("detective", r.finding, { fresh: true });
    note("調査官ホー", `${label}: ${r.finding}`);
    live.toolResponse([{ id: call.id, name: call.name, response: { result: `調査官ホーの報告（画面に証拠品として出した）: ${r.finding}。書記官はこの証拠品がだれの言い分に関係するかを二人に聞く。` } }]);
  } catch (e) {
    live.toolResponse([{ id: call.id, name: call.name, response: { result: "調査官ホーは調べきれなかった。書記官は二人に、ほかに証拠がないか聞く。" } }]);
  }
}
function showEvidence(card) {
  const big = card.cloneNode(true);
  big.className = "evBig";
  $("stage").append(big);
  setTimeout(() => big.remove(), 4500);
}

// 弁護人が自分から割り込む：子どもの発言のたびに、2人の弁護人（別々の AI）が「そこ、ヘン」をするか決める
let lastObjector = "", lawyerBusy = false;
// 原告・被告の名前：開廷の前に入れてもらう（音声の聞き違えで「カントウさん」になった 10/16）。入っていなければ最初の発言から拾う
const parties = [];
function showParties() {
  if (mode === "solo") {
    if (parties[0]) $("balP").textContent = `${parties[0]}（${side}）`;
    return;
  }
  if (parties[0]) $("balP").textContent = parties[0]==="原告" ? "原告" : `${parties[0]}（原告）`;
  if (parties[1]) $("balD").textContent = parties[1]==="被告" ? "被告" : `${parties[1]}（被告）`;
  // 話している人の名札にも呼び名を足す。
  CAST.plaintiff.name = parties[0] && parties[0]!=="原告" ? `原告 ${parties[0]}` : "原告";
  CAST.defendant.name = parties[1] && parties[1]!=="被告" ? `被告 ${parties[1]}` : "被告";
  if (who === "plaintiff" || who === "defendant") $("nameplate").textContent = CAST[who].name;
}
// 子どもが話したときに光らせる席。ひとりで挑戦は証言台。ふたりで対戦は原告か被告：
// 本人の名乗り（「〇〇です」）→ 声と口元が一致した席 → 直前に書記官が呼びかけた人 → 今の段（原告／被告）→ 原告
// 発言に相手の名前が入っているだけでは動かさない（10/23「アカさんの発言で被告の席が光った」）
let lastCalled = -1; // 0=原告, 1=被告, -1=まだ呼ばれていない
function childSeat(text = "") {
  if (mode === "solo") return "witness";
  const self = selfNamedParty(text, parties);
  if (self >= 0) return self === 1 ? "defendant" : "plaintiff";
  const seen=floor?.participant(performance.now());
  if (seen>=0) return seen ? "defendant" : "plaintiff";
  if (floor?.conflict) return "witness";
  if (lastCalled >= 0) return lastCalled === 1 ? "defendant" : "plaintiff";
  return duel?.next === 1 ? "defendant" : "plaintiff";
}
function cleanName(value) {
  return String(value||"").trim().replace(/さん$/,"").replace(/[^ぁ-んァ-ヶー一-龠a-zA-Z0-9]/g,"").slice(0,12);
}
function nameRule(){
  return "呼び名は"+(mode==="solo"?"挑戦者="+parties[0]:"原告="+parties[0]+"、被告="+parties[1])+"。敬称はさん。名前の訂正時は訂正後の呼び名を優先し、以前の呼び名を使わない。";
}
$("music").onclick=()=>beat?.toggle?.();
$("changeName").onclick=()=>editName(0);
$("changeOther").onclick=()=>editName(1);
function editName(i){
  const next=window.prompt("呼び名（空欄で役名に戻す）",parties[i]||"");
  if(next===null)return;
  parties[i]=cleanName(next)||(mode==="solo"?"チャレンジャー":i?"被告":"原告");
  showParties();
  live?.send({clientContent:{turns:[{role:"user",parts:[{text:"（呼び名の訂正。"+nameRule()+" 採点せず今のラウンドを続けてください。）"}]}],turnComplete:false}});
};
let checkQueue = Promise.resolve();
function lawyersCheck(statement) {
  // 前の発言を判定しているあいだに来た発言も、順番に判定する（10/16 ラウンド3が数えられなかった）
  checkQueue = checkQueue.then(() => lawyersCheckNow(statement)).catch(() => {});
}
async function lawyersCheckNow(statement) {
  if (!live || judging) return;
  lawyerBusy = true;
  try {
    const recent = record.slice(-8).map((r) => `${r.who}: ${r.text}`).join("\n");
    const r =
      mode === "solo"
        ? await api("/api/opponent", { topic: topic?.motion, side, record: recent, last: statement, level: rivalInfo.level })
        : await api("/api/lawyers", { record: recent, last: statement, plaintiff: parties[0], defendant: parties[1] });
    swayBy(r.sway ?? 0);
    if (mode === "solo" && statement.length >= 3) soloPoint(r, statement);
    // 対戦モードでは勝手に「そこ、ヘン」を出さない（10/16「勝手に合図が発動する」）。異議は子どもが言う・押す
    if (false && mode === "solo" && r.id && r.id !== lastObjector) { // 10/16「すぐ割り込んでくる」→ 相手はコン太のターンでだけ話す
      lastObjector = r.id;
      // 話している途中に割り込むとせりふが切れる（10/16）。いまの人が話し終わるまで待つ
      for (let i = 0; i < 40 && speaker?.busy; i++) await new Promise((w) => setTimeout(w, 250));
      onStage(r.id, r.line, { fresh: true });
      objectionCount++;
      heat(15);
      react("objection");
      await shout(CALL);
      note(r.name, r.line);
      live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（${r.name}が割り込みました:「${r.line}」。書記官は「どこが気になった？」と言い、${r.name}の言い分を受けて、相手の子に聞いてください）` }] }], turnComplete: true } });
    } else lastObjector = "";
  } catch {}
  lawyerBusy = false;
}

// 証拠品：カメラで撮って Live に見せる（判事にも名前を渡す）
async function showCamera() {
  camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  $("video").srcObject = camStream;
  $("cam").style.display = "block";
}
function hideCamera() {
  camStream?.getTracks().forEach((t) => t.stop());
  $("cam").style.display = "none";
}
function submitEvidence() {
  const v = $("video");
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = Math.round((640 * v.videoHeight) / v.videoWidth) || 480;
  c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL("image/jpeg", 0.8);
  const label = `証拠品${evidence.length + 1}`;
  evidence.push({ label, dataUrl, side: duel ? duelSide("") : undefined });
  const card = document.createElement("div");
  card.className = "ev";
  card.innerHTML = `<img src="${dataUrl}" alt=""><div>${label}</div>`;
  $("evidence").append(card);
  hideCamera();
  evidenceCount++;
  heat(20);
  if (!duel) score(80, "証拠");
  shout("これが証拠だ！");
  live.send({ realtimeInput: { video: { data: dataUrl.split(",")[1], mimeType: "image/jpeg" } } });
  live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `（${label}が提出されました。何が写っているか確かめてください）` }] }], turnComplete: true } });
  note("証拠品", `${label}を提出`);
}

function closeCourt(again=false) {
  ++courtGen;
  userClosed=true;
  clearInterval(robotTimer);
  $("robotPanel").hidden = true;
  window.speechSynthesis?.cancel();
  closeEyes();
  clearInterval(soloClock);
  clearInterval(turnTimer);
  clearInterval(quietTimer);
  clearTimeout(duelTimer);
  stopMic?.();
  live?.close();
  speaker?.stop();
  beat?.stop();
  if(again)try{sessionStorage.setItem("courtAgain","1")}catch{}
  location.reload();
}

$("open").onclick = () => {
  mode = "versus";
  $("intro").classList.add("hide");
  document.body.classList.remove("solo");
  document.body.classList.add("versus");
  $("topicCard").style.display = "none";
  openCourt(false);
};
// ひとりで挑戦：お題を選んで、賛成か反対かを決めてから開廷
$("solo").onclick = async () => {
  $("intro").classList.add("hide");
  $("topics").innerHTML = "<p>お題を用意しています…</p>";
  $("topics").style.display = "block";
  try {
    const { topics } = await Promise.race([api("/api/topics"),new Promise((_,reject)=>setTimeout(()=>reject(new Error("応答がありません")),12000))]);
    if(!Array.isArray(topics)||!topics.length)throw new Error("お題がありません");
    // いま話題を先に、定番はまぜて。🔀 で次の4つ（10/16「テーマはシャッフルできない？」）
    const mix = (a) => a.map((t) => [Math.random(), t]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    // いま話題を先に、そのあとはAIの新作と定番をまぜる
    const pool = [...mix(topics.filter((t) => t.source)), ...mix(topics.filter((t) => !t.source))];
    // シェアのリンク（?t=お題）から来たら、そのお題を先頭に（ニュースが変わっていても、お題だけで遊べる）
    const shared = new URLSearchParams(location.search).get("t")?.slice(0, 40);
    if (shared) {
      const i = pool.findIndex((t) => t.motion === shared);
      pool.unshift(i >= 0 ? pool.splice(i, 1)[0] : { motion: shared, background: "シェアされたお題だよ。", detail: "友だちがシェアしたお題。あなたはどっち派？", source: null });
    }
    let page = 0, chosen;
    const draw = () => {
      const shown = Array.from({ length: Math.min(4, pool.length) }, (_, i) => pool[(page * 4 + i) % pool.length]);
      chosen = shown[0];
      $("topicList").innerHTML = shown
        .map((t, i) => `<button class="topic sub" data-i="${i}"><span><b>${esc(t.motion)}</b><small>${esc(t.detail ?? t.background)}${t.source ? "（いま話題から）" : t.fresh ? "（AIの新作）" : ""}</small></span></button>`)
        .join("");
      $("topicList").querySelectorAll(".topic").forEach((b) => (b.onclick = () => {
        chosen = shown[Number(b.dataset.i)];
        $("topicList").querySelectorAll(".topic").forEach((x) => x.classList.toggle("chosen", x === b));
      }));
      $("topicList").querySelector(".topic").classList.add("chosen");
    };
    $("topics").innerHTML =
      `<div class="pickRow"><button id="topicBack" class="mini">← もどる</button><span class="pick">お題をえらぼう</span><button id="shuffle" class="mini">↻ 入れかえ</button></div><div id="topicList"></div>` +
      `<div class="sides"><button class="side" data-s="賛成"><span>賛成で挑む</span></button><button class="side sub" data-s="反対"><span>反対で挑む</span></button></div>`;
    draw();
    $("topicBack").onclick = () => {
      $("topics").style.display = "none";
      $("intro").classList.remove("hide");
    };
    $("shuffle").onclick = () => {
      page++;
      draw();
    };
    $("topics").querySelectorAll(".side").forEach((b) => (b.onclick = async () => {
      if(document.body.classList.contains("inCourt"))return;
      document.body.classList.add("inCourt");
      $("topics").style.display="none";
      $("intro").classList.add("hide");
      status("対戦を準備中…");
      mode = "solo";
      document.body.classList.remove("versus");
      document.body.classList.add("solo");
      topic = chosen;
      side = b.dataset.s;
      try {
        // 証拠カード（証拠のカード）を3つ配る。論破タイムで撃つ弾
        api("/api/kotodama", { topic: topic.motion, side, detail: topic.detail ?? topic.background, pro: topic.pro, con: topic.con })
          .then((k) => {
            bullets = k.bullets ?? [];
            showHintCards();
          })
          .catch(() => (bullets = []));
        rivalInfo = await Promise.race([api("/api/rival", {}),new Promise(resolve=>setTimeout(()=>resolve(rivalInfo),4000))]);
        rivalInfo.lastResult = rivalInfo.last;
        startLevel = rivalInfo.level ?? 1;
      } catch {}
      $("topics").style.display = "none";
      // お題は1行。くわしくは開いたときだけ（PCでスクロールが要った 10/16）
      $("topicCard").innerHTML = `<details><summary><b>お題：${esc(topic.motion)}</b> <small>${esc(side)}側　▾</small></summary><p>${esc(topic.detail ?? topic.background)}</p><div class="pc"><span>賛成：${esc(topic.pro ?? "？")}</span><span>反対：${esc(topic.con ?? "？")}</span></div>${topic.source && safeUrl(topic.source.url) ? `<small>話題のもと：<a href="${esc(safeUrl(topic.source.url))}" target="_blank" rel="noopener noreferrer">${esc(topic.source.title)}</a></small>` : ""}</details>`;
      $("topicCard").style.display = "block";
      showHintCards();
      shout("あなた VS コン太");
      openCourt(false);
    }));
  } catch (e) {
    $("topics").innerHTML = `<p>お題を取得できませんでした。 ${esc(e.message)}</p><button id="pickBack">タイトルへ</button> <button id="pickRetry">もう一度</button>`;
    $("pickBack").onclick=()=>{$("topics").style.display="none";$("intro").classList.remove("hide")};
    $("pickRetry").onclick=()=>$("solo").click();
  }
};
$("resume").onclick = () => openCourt(true);
// 声の担当の選択は、手元で動かしているときだけ出す
if (isLocal(location) && $("voicePick")) {
  $("voicePick").innerHTML = Object.entries(VOICES).map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
  $("voicePick").value = voicePick;
  $("voicePick").onchange = () => saveVoice(localStorage, (voicePick = $("voicePick").value));
  $("voiceRow").hidden = false;
  $("robotPick").checked = robotPick;
  $("robotPick").onchange = () => {
    robotPick = $("robotPick").checked;
    try { localStorage.setItem("court-robot", robotPick ? "1" : ""); } catch {}
  };
  $("robotRow").hidden = false;
}
$("close").onclick = () => closeCourt();
$("resetCourt").onclick = () => closeCourt();
$("ronpa").onclick = () => ronpa();
$("turnBtn").onclick = () => live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: "（以上です。子どもが話し終わりました。受けて次へ進んでください）" }] }], turnComplete: true } });
$("pauseBtn").onclick = togglePause;
$("verdictBtn").onclick = () => {
  if (!live || judged) return;
  shout("判決を求む！");
  live.send({ clientContent: { turns: [{ role: "user", parts: [{ text: "判決お願いします！（判決ボタンが押されました。すぐ call_judge を呼んでください）" }] }], turnComplete: true } });
};
$("objection").onclick = () => {
  if (!showCall() || duel) return;
  live?.send({ clientContent: { turns: [{ role: "user", parts: [{ text: CALL }] }], turnComplete: true } });
};
$("evidenceBtn").onclick = showCamera;
$("submitEv").onclick = submitEvidence;
$("cancelEv").onclick = hideCamera;
$("pass").value = localStorage.getItem("ouchi-court-pass") ?? "";
$("pass").oninput = () => localStorage.setItem("ouchi-court-pass", $("pass").value);

// 確かめ用（?debug のときだけ）：声の代わりに文字で発言する
if (new URLSearchParams(location.search).has("debug")) {
  window.__events = [];
  window.__court = {
    // 子ども役の声（mp3）を流し、流し終わってから発言として送る（デモ動画用）
    speak(text, url) {
      evt("child", text);
      onStage(childSeat(text), text, { fresh: true });
      return new Promise((done) => {
        const a = new Audio(url);
        a.onended = a.onerror = () => {
          ignoreHeardUntil = Date.now() + 15000;
          flyStatement(text);
          note("証言台", text);
          closeNote();
          live.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
          done();
        };
        a.play().catch(() => a.onended());
      });
    },
    async showShare(ms = 4500) {
      const url = URL.createObjectURL(await shareImage(document.querySelector("#result .rt")?.textContent || "勝訴！", location.origin));
      const el = document.createElement("div");
      el.id = "sharePreview";
      el.innerHTML = `<img src="${url}" alt="">`;
      $("stage").append(el);
      evt("share", "");
      await new Promise((r) => setTimeout(r, ms));
      el.remove();
    },
    events: () => window.__events,
    say(text) {
      ignoreHeardUntil = Date.now() + 15000;
      flyStatement(text);
      onStage(childSeat(text), text, { fresh: true });
      note("証言台", text);
      closeNote();
      live.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
    },
    ronpa: () => ronpa(),
    glitch: () => glitchRoulette(),
    shareImg: async (title = "勝訴！", me = 12, rv = 3, t = "夏休みは、もっと長くするべき？") => {
      soloScore = { player: me, rival: rv };
      topic = { motion: t };
      return URL.createObjectURL(await shareImage(title, location.origin));
    },
    cut: async () => { await cutIn("そこ、おかしいよ！"); await breakGlass(); },
    state: () => ({ show: robotFace.show, facing: robotFacing, plays: duel?.plays, totals: duel?.totals, next: duel?.next, left: pace.left(performance.now()), hinted: pace.hinted, voice: voiceNow(), sound: speaker?.level(), busy: speaker?.busy, myTurn, turnLeft, connected: live?.ws?.readyState, mode, ...dbg }),
  };
}


// 対戦モードは今は出さない（10/16「対戦はまだいらないかも」）。コードは残す

$("resume").style.display = "none";
// タイトル画面に、ライバルの戦績を出す
async function loadRival() {
  try {
    const r = await api("/api/rival", {});
    const n = (r.wins ?? 0) + (r.losses ?? 0) + (r.draws ?? 0);
    $("rivalLine").textContent = n ? `Lv${r.level}｜あなたの ${r.wins}勝 ${r.losses}敗${r.draws ? ` ${r.draws}分` : ""}${r.last === "win" ? "（リベンジに燃えている！）" : ""}` : "はじめての対決！";
  } catch {}
}
loadRival();

try {
 if(sessionStorage.getItem("courtAgain")==="1"){
  sessionStorage.removeItem("courtAgain");
  $("solo").click();
 }
}catch{}
