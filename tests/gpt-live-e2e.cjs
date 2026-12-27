// 「ふたりで対戦」を GPT-Live で通す。OpenAI の代わりに、2つ目のページが WebRTC の相手をする（外へは出ない・鍵も使わない）。
// 使い方: NODE_PATH=<playwright が入っている node_modules> node tests/gpt-live-e2e.cjs
// ROBOT=1 を付けると、ロボット版（画面なし）を通す。
const { chromium } = require("playwright");
const http = require("node:http");
let failed = 0;
const check = (name, cond, detail = "") => { console.log(`${cond ? "ok" : "not ok"} - ${name}${cond ? "" : `  (${JSON.stringify(detail)})`}`); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) { const v = await fn(); if (v) return v; } return null; };

(async () => {
  process.env.OPENAI_API_KEY = "sk-test-not-real";
  const browser = await chromium.launch({ headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ permissions: ["microphone", "camera"] });

  // 偽の OpenAI
  const ai = await ctx.newPage();
  await ctx.route("http://ai.test/", (r) => r.fulfill({ contentType: "text/html", body: "<p>fake" }));
  await ai.goto("http://ai.test/");
  await ai.evaluate(() => {
    window.got = [];
    window.answer = async (sdp) => {
      const pc = (window.pc = new RTCPeerConnection());
      const ac = (window.ac = new AudioContext());
      const osc = ac.createOscillator(), out = ac.createMediaStreamDestination();
      window.tone = ac.createGain();
      tone.gain.value = 0;
      osc.connect(tone).connect(out);
      osc.start();
      pc.addTrack(out.stream.getAudioTracks()[0], out.stream);
      pc.ontrack = (e) => {
        const a = new Audio(); a.muted = true; a.srcObject = e.streams[0]; a.play();
        const m = ac.createAnalyser(), w = new Float32Array(2048); m.fftSize = 2048;
        ac.createMediaStreamSource(e.streams[0]).connect(m);
        window.micPeak = async (ms) => { let p = 0; for (const end = performance.now() + ms; performance.now() < end; await new Promise((r) => setTimeout(r, 25))) { m.getFloatTimeDomainData(w); for (const v of w) p = Math.max(p, Math.abs(v)); } return p; };
      };
      pc.ondatachannel = (e) => {
        window.dc = e.channel;
        dc.onmessage = (m) => got.push(JSON.parse(m.data));
        dc.onopen = () => dc.send(JSON.stringify({ type: "session.started", session: { id: "live_test" } }));
        if (dc.readyState === "open") dc.onopen();
      };
      await pc.setRemoteDescription({ type: "offer", sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      if (pc.iceGatheringState !== "complete") await new Promise((r) => { setTimeout(r, 1500); pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && r(); });
      return pc.localDescription.sdp;
    };
  });
  const push = (m) => ai.evaluate((m) => dc.send(JSON.stringify(m)), m);
  const got = () => ai.evaluate(() => got);
  const clear = () => ai.evaluate(() => { got.length = 0; });
  const tone = (v) => ai.evaluate((v) => { tone.gain.value = v; }, v);
  const said = (delta) => push({ type: "session.output_transcript.delta", delta });
  const heard = (delta) => push({ type: "session.input_transcript.delta", delta });

  let request, auth;
  globalThis.fetch = async (url, init) => {
    if (url !== "https://api.openai.com/v1/live/sessions") throw new Error("外への通信: " + url);
    request = JSON.parse(init.body);
    auth = init.headers.authorization;
    return Response.json({ session: { id: "live_test" }, transport: { type: "webrtc", sdp: await ai.evaluate((s) => answer(s), request.transport.sdp) } }, { status: 201 });
  };
  const server = http.createServer(require("../rdk/server.cjs"));
  await new Promise((r) => server.listen(8899, "127.0.0.1", r));

  const page = await ctx.newPage();
  // 子ども側のマイク。mic(音量) で、声が出ている・だまっているを作る
  await page.addInitScript(() => {
    const gains = (window.gains = []);
    window.spoken = []; // Mac の控えの声
    speechSynthesis.speak = (u) => { spoken.push(u.text); setTimeout(() => u.onend?.(), 300); };
    navigator.mediaDevices.getUserMedia = ((real) => async (want) => {
      if (!want.audio) return real(want);
      const ac = new AudioContext(), osc = ac.createOscillator(), out = ac.createMediaStreamDestination();
      const gain = ac.createGain();
      gain.gain.value = 0;
      gains.push(gain);
      osc.connect(gain).connect(out);
      osc.start();
      return out.stream;
    })(navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices));
  });
  const mic = (v) => page.evaluate((v) => { for (const g of gains) g.gain.value = v; }, v);
  const errors = [], calls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/*", async (r) => {
    const name = new URL(r.request().url()).pathname;
    calls.push({ name, body: r.request().postDataJSON() });
    if (name === "/api/gpt-live") return r.continue();
    if (name === "/api/voice" && /勝ち/.test(calls.at(-1).body.text)) return r.fulfill({ json: { audio: Buffer.alloc(48000).toString("base64"), mimeType: "audio/L16" } });
    if (name === "/api/verdict" && process.env.ROBOT) return r.fulfill({ json: { speech: "半分こにしなさい。", punishment: { id: "oshiri", text: "おしりで自分の名前を書く", seconds: 3 } } });
    if (name === "/api/verdict") { await sleep(1500); return r.fulfill({ json: { speech: "判決を言い渡します。半分こにしなさい。", winner: "draw", stamp: "和解", who: "二人", panel: [], sentence: "握手" } }); }
    return r.fulfill({ status: 503, json: { error: "stubbed" } });
  });
  // 偽の RDK X5（カメラの代わりに、口と手の状態を返す）
  const eyes = { on: true, mouths: ["still", "still"], hands: [0, 0] }, robot = [];
  await page.route("http://127.0.0.1:8765/eyes", (r) => {
    if (!eyes.on) return r.abort();
    const sent = r.request().postDataJSON();
    if (JSON.stringify(sent) !== JSON.stringify(robot.at(-1))) robot.push(sent);
    return r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { fresh: { face: true, body: true }, mouths: eyes.mouths, hands: eyes.hands, faces: 2, tracks: ["1", "2"], output: "wifi-on", expressions: true, cues: true, shows: true } });
  });
  await page.goto("http://127.0.0.1:8899/?debug#court-eyes=" + "a".repeat(32));
  check("手元の画面には、声の選択が出る", await page.locator("#voicePick").isVisible());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.selectOption("#voicePick", "gpt");
  if (process.env.ROBOT) await page.check("#robotPick");
  await page.reload();
  check("選んだ声を覚えている", (await page.inputValue("#voicePick")) === "gpt");
  async function robotGame() {
    const state = () => page.evaluate(() => window.__court.state());
    const panel = () => page.evaluate(() => ({ show: document.getElementById("robotFace").dataset.show, open: !document.getElementById("robotPanel").hidden, note: document.getElementById("robotNote").textContent }));
    const shows = () => robot.map((x) => x.show).filter((x, i, all) => x && x !== all[i - 1]);
    const clerk = async (text, ms = 700) => { await tone(0.4); await said(text); await sleep(ms); await tone(0); await until(async () => !(await state()).busy); };
    const told = (re) => until(async () => (await got()).find((e) => re.test(e.content ?? "")), 12000);
    const pixel = (x, y) => page.evaluate(([x, y]) => [...document.getElementById("robotFace").getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)], [x, y]);
    const shot = (n) => process.env.SHOT && page.screenshot({ path: process.env.SHOT.replace(".png", `-robot-${n}.png`) });
    check("画面の代わりに、顔の控えが出る", (await panel()).open);
    check("画面の話をしない決まりが届く", request.session.instructions.includes("画面はない"));
    await tone(0.4);
    await said("開廷！ 原告さん、何があった？");
    check("書記官が話すと、口が動く", await until(() => shows().includes("t")));
    await tone(0);
    await until(async () => !(await state()).busy);
    check("話し終わると、口を閉じて原告を向く", await until(() => robot.at(-1).show === "i" && robot.at(-1).look === "left" && robot.at(-1).led === true), robot.at(-1));
    await heard("昨日プリンを2個買ったのに、朝には1個もなかった");
    await clerk("2個も！？ 被告さん、どうだった？");
    await clear();
    check("だまるとヒント", !!(await told(/考え中/)));
    check("残り5秒が、顔に数字で出る", await until(() => shows().includes("n5-1"), 9000), shows());
    const [r, , bl] = await pixel(310, 230);
    check("控えに、コン太側の青い絵が出ている", bl > 120 && r < 90, await pixel(310, 230));
    await shot("count");
    check("数字は1まで進む", await until(() => shows().includes("n1-1"), 6000), shows());
    const pass = await told(/時間切れでパス/);
    check("パスと一緒に、点数を読み上げてもらう", /原告さん20点、被告さん0点/.test(pass?.content ?? "") && /ラウンド2、原告さん/.test(pass?.content ?? ""), pass);
    check("ラウンドの変わり目に、顔に点数", await until(() => shows().includes("s20-0")), shows());
    await shot("score");
    await clerk("ドンマイ！ 20対0！ 原告さん、ツッコミどうぞ！");
    await sleep(1700);
    eyes.mouths = ["still", "moving"];
    await mic(0.5);
    check("割り込むと「静粛に！」の顔で、割り込んだ子を向く", await until(() => robot.some((x) => x.show === "q" && x.look === "right"), 3000), shows());
    const red = await pixel(4, 4);
    check("「静粛に！」は、赤い絵", red[0] > 150 && red[2] < 90, red);
    await shot("quiet");
    await mic(0);
    eyes.mouths = ["still", "still"];
    check("「静粛に！」は、声でも言う", (await page.evaluate(() => spoken)).includes("静粛に！"));
    await sleep(2200);
    await heard("冷蔵庫に名前を書いた紙を貼っていたから、わたしのだと分かる");
    await clerk("名前つき！ 被告さん、崩せる？");
    await heard("朝は暗かったので、紙が見えなかった");
    await clear();
    await clerk("なるほど、暗かった！");
    const next = await told(/ここまで/);
    check("書記官が受けて止まったら、点数と次の人を知らせる", /ラウンド3、原告さんに決め手（得点2倍）/.test(next?.content ?? ""), next);
    await sleep(1500);
    check("知らせは1回だけ", (await got()).filter((e) => /ここまで/.test(e.content ?? "")).length === 1);
    await clerk("最後は2倍！ 原告さん！");
    await heard("昨日の夜は1個残っていたのを見た");
    await clerk("決め手！ 被告さん、最後！");
    await heard("でも今朝ぼくが見たときは2個あった");
    await clear();
    await clerk("そこまで！");
    const s = await state(), win = s.totals[0] > s.totals[1] ? 0 : 1;
    check("6手で、判決へ", s.plays.length === 6, s);
    check("勝った子を向いて、顔に勝ち", await until(() => robot.some((x) => x.show === `w${win}` && x.look === ["left", "right"][win]), 15000), robot.slice(-5));
    await shot("win");
    const verdict = calls.find((c) => c.name === "/api/voice" && /対/.test(c.body.text))?.body.text;
    check("判決の声は、点数と勝ちから始まる", verdict?.startsWith(`判決！ ${s.totals.join("対")}で、${["原告", "被告"][win]}の勝ち！`), verdict);
    check("ルーレットは、罰ゲームをする子を向いて回る", await until(() => robot.some((x) => x.show === `r6-${1 - win}` && x.look === ["right", "left"][win]), 9000), robot.slice(-5));
    await sleep(3000);
    await shot("spin");
    check("AI の声が来なくても、罰ゲームを声で言う", await until(async () => (await page.evaluate(() => spoken)).some((t) => /罰ゲームは、.*おしりで自分の名前を書く！ よーい、スタート！/.test(t)), 9000), await page.evaluate(() => spoken));
    check("罰ゲームの秒数が、顔に出る", await until(() => shows().includes(`n1-${1 - win}`) && shows().includes(`n3-${1 - win}`), 6000), shows());
    check("締めの指示が届く", !!(await told(/これにて閉廷/)));
    check("画面だけの投票とルーレットは出さない", !(await page.locator("#vote.on, #roulette.on").count()));
    await push({ type: "session.closed", reason: "expired" });
    await page.click("#close", { timeout: 4000 });
    check("閉廷すると、控えも閉じる", !(await panel()).open);
    check("画面のエラーがない", errors.length === 0, errors);
    await browser.close();
    server.close();
    console.log(failed ? `# fail ${failed}` : "# all ok");
    process.exit(failed ? 1 : 0);
  }
  await page.click("#open");
  const status = () => page.locator("#status").textContent();
  check("接続して、マイクが始まる", await until(async () => /マイク ON/.test(await status()), 15000), await status());
  check("鍵はサーバーだけが使い、ブラウザの通信には出ない", auth === "Bearer sk-test-not-real" && !JSON.stringify(calls).includes("sk-test"));
  check("Gemini のトークンは取りに行かない", !calls.some((c) => c.name === "/api/token"));
  if (process.env.ROBOT) return await robotGame();
  check("待つ設定と、待ち方の決まりが届く", request?.session.speech_eagerness === "low" && request.session.instructions.includes("黙っている時間は画面が計っている") && request.session.instructions.includes("３本勝負"));
  check("開廷の一言を頼んである", request?.session.input[0].content[0].text === "開廷してください。");
  await mic(0.5);
  check("子ども側の声が相手に届く", (await ai.evaluate(() => micPeak(1500))) > 0.01);
  await mic(0);

  // 書記官が話す
  const state = () => page.evaluate(() => window.__court.state());
  await tone(0.4);
  await said("原告さん、何があったの？");
  check("書記官のことばが画面に出る", await until(async () => /何があったの/.test(await page.locator("#log").textContent())));
  const on = await until(async () => { const s = await state(); return s.sound > 0.05 && s.busy && s; });
  check("書記官の声が、スピーカーから出る", !!on, await state());
  await tone(0);
  const turns = (await state()).tc;
  await sleep(1500);
  check("声が止まると、番の終わりが1回だけ伝わる", (await state()).tc === turns + 1 && !(await state()).busy, await state());

  // 1手目：言いかけて、言い直して、言い終わる
  const cues = () => robot.map((x) => x.cue).filter(Boolean);
  const clerk = async (text, ms = 700) => { await tone(0.4); await said(text); await sleep(ms); await tone(0); await until(async () => !(await state()).busy); };
  const told = (re) => until(async () => (await got()).find((e) => re.test(e.content ?? "")), 12000);
  const count = () => page.locator("#paceCount").textContent();
  check("RDK には、番の子の向きが届く", robot.at(-1)?.look === "left", robot.at(-1));
  await clear();
  await heard("妹が食べた。言い直します");
  const redo = await told(/直前の発言は取り消し/);
  check("言い直しが、同じ人の話を聞く指示になる", !!redo, await got());
  check("取り消した発言は、記録に残らない", !/妹が食べた/.test(await page.locator("#log").textContent()), await page.locator("#log").textContent());
  await heard("昨日プリンを2個買ったのに、朝には1個もなかった");
  await clerk("2個も！？ 被告さん、どうだった？");
  let s = await state();
  check("1手目を採点して、被告の番になる", s.plays.length === 1 && s.totals[0] === 20 && s.next === 1, s);
  check("RDK の向きも、被告に変わる", await until(() => robot.at(-1).look === "right"), robot.at(-1));

  // だまる → ヒント → 数字 → 声が出たら数え直し → パス
  await clear();
  const t0 = Date.now();
  const hint = await told(/考え中/);
  const hintAt = Date.now() - t0;
  check("だまって約6秒で、書記官がヒントを出す", !!hint && hintAt > 4500 && hintAt < 8500, hintAt);
  check("ヒントは、答えではなく糸口", /ヒント案/.test(hint?.content ?? ""), hint);
  await clerk("コン太です！ 最初に見たときは？");
  check("ヒントのすぐあとは、まだ数字を出さない", (await count()) === "", await count());
  check("終わりが近づくと、5 から数える", await until(async () => (await count()) === "5", 7000), await count());
  await sleep(1300);
  check("数字が減る", /^[34]$/.test(await count()), await count());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace(".png", "-count.png") });
  await mic(0.5);
  await sleep(500);
  check("口がふたりとも止まっているときの物音では、数え直さない", (await count()) !== "", await count());
  eyes.mouths = ["still", "moving"];
  check("声が出たら、数字が消えて数え直す", await until(async () => (await count()) === "" && (await state()).left > 6000, 1000), await state());
  await mic(0);
  eyes.mouths = ["still", "still"];
  check("数え直しても、同じ人の番のまま", (await state()).plays.length === 1);
  await clear();
  check("それでもだまっていたら、明るくパス", !!(await told(/時間切れでパス。責めずに/)), await got());
  s = await state();
  check("パスは0点の1手で、ラウンド2へ", s.plays.length === 2 && s.plays[1].skip && s.next === 0, s);
  await clerk("ドンマイ！ ツッコミ合戦！ 原告さん、どうぞ！");

  // 「待って」
  await heard("ちょっと待って");
  await sleep(400);
  check("「待って」で、15秒のびる", (await state()).left > 18000, (await state()).left);
  await until(async () => /./.test(await status()));

  // 相手の番に割り込む（口が動いて、声もしている）
  const interrupt = async () => {
    const before = cues().length;
    eyes.mouths = ["still", "moving"];
    await mic(0.5);
    await until(() => cues().slice(before).includes("order"), 2500);
    await mic(0);
    eyes.mouths = ["still", "still"];
    return cues().slice(before).includes("order");
  };
  await sleep(1600);
  await clear();
  check("相手の番に割り込むと、「静粛に！」", (await interrupt()) && /静粛に/.test(await page.locator("#shout").textContent()), robot.slice(-4));
  check("ロボは割り込んだ子を向く", robot.some((x) => x.cue === "order" && x.look === "right"), robot.slice(-4));
  check("書記官には黙って知らせ、番は変えない", !!(await told(/割り込んだ言葉には答えない/)) && (await state()).next === 0);
  check("1回目は注意だけ（点は動かない）", (await state()).totals.join() === "20,0", (await state()).totals);
  await sleep(4500);
  check("2回目は、番の子に10点", (await interrupt()) && (await state()).totals.join() === "30,0", await state());
  await sleep(2200);

  // 残りの4手。早く判決を押しても、3ラウンド終わるまで始まらない
  await clear();
  await push({ type: "response.event", event: { type: "response.output_item.done", item: { type: "function_call", call_id: "early", name: "call_judge", arguments: "{}" } } });
  await push({ type: "response.event", event: { type: "response.completed" } });
  const early = await until(async () => (await got()).find((e) => e.item?.call_id === "early"));
  check("書記官が早まっても、3ラウンド終わるまで判決は始まらない", /まだラウンド/.test(early?.item.output ?? "") && !calls.some((c) => c.name === "/api/verdict"));
  await heard("冷蔵庫に名前を書いた紙を貼っていたから、わたしのだと分かる");
  await clerk("名前つき！ 被告さん、崩せる？");
  await heard("朝は暗かったので、紙が見えなかった");
  await clerk("暗かった！ 最後は2倍！ 原告さん！");
  s = await state();
  check("4手でラウンド3", s.plays.length === 4 && /ラウンド 3\/3/.test(await page.locator("#soloScore").textContent()), s);

  // 一時停止
  await tone(0.4);
  await until(async () => (await state()).busy);
  await page.click("#pauseBtn");
  await sleep(700);
  check("一時停止中は、書記官の声も止まる", (await state()).sound < 0.03, await state());
  await tone(0);
  await mic(0.5);
  check("一時停止中は、マイクの声を送らない", (await ai.evaluate(() => micPeak(2500))) < 0.005);
  await page.click("#pauseBtn");
  await mic(0.5);
  check("再開すると、また届く", (await ai.evaluate(() => micPeak(2500))) > 0.01);

  await mic(0);
  await tone(0);

  // 証拠品の写真
  await clear();
  await page.click("#evidenceBtn");
  await until(() => page.evaluate(() => document.getElementById("video").videoWidth > 0));
  await page.click("#submitEv");
  const photo = await until(async () => (await got()).find((e) => e.type === "response.item.create"));
  const url = photo?.item.content[1].image_url ?? "";
  check("証拠品の写真が、裏方に届く", url.startsWith("data:image/jpeg;base64,") && (await got()).some((e) => e.type === "response.create"), url.length);

  // 声で頼まれた調査
  await clear();
  await push({ type: "response.event", event: { type: "response.output_item.done", item: { type: "function_call", call_id: "c1", name: "investigate", arguments: '{"query":"プリンの数","mode":"search"}' } } });
  await push({ type: "response.event", event: { type: "response.completed" } });
  const result = await until(async () => (await got()).find((e) => e.item?.type === "function_call_output"));
  check("調査官の呼び出しが動いて、結果を返す", result?.item.call_id === "c1" && (await got()).at(-1).type === "response.create", await got());

  // 最後の2手 → 画面が判決を始める
  await clear();
  await heard("昨日の夜は1個残っていたのを見た");
  await clerk("決め手！ 被告さん、最後！");
  await heard("でも今朝ぼくが見たときは2個あった");
  await clerk("出そろいました！");
  s = await state();
  check("6手そろうと、合議が自動で始まる", s.plays.length === 6 && await until(() => calls.some((c) => c.name === "/api/verdict")), s);
  const winner = s.totals[0] === s.totals[1] ? "draw" : ["原告", "被告"][+(s.totals[1] > s.totals[0])];
  const asked = calls.find((c) => c.name === "/api/verdict")?.body;
  check("勝ち負けは、点数で決まる", JSON.stringify(asked).includes(s.totals.join("対")) && JSON.stringify(asked).includes(winner), asked);
  await sleep(500);
  await mic(0.5);
  check("合議中は、マイクの声を送らない", (await ai.evaluate(() => micPeak(600))) < 0.005);
  await said("えーと判決は");
  await sleep(300);
  check("合議中の書記官のことばは、画面に出さない", !/えーと判決は/.test(await page.locator("#log").textContent()));
  const after = await until(async () => (await got()).find((e) => /これにて閉廷/.test(e.content ?? "")), 40000);
  check("判決のあと、締めの指示が届く", !!after, await status());
  check("判決は1回だけ", calls.filter((c) => c.name === "/api/verdict").length === 1);

  check("ロボへの合図が、順番どおり1回ずつ届く", ["hint", "hurry", "pass", "round", "order", "verdict"].every((c) => cues().includes(c)) && cues().filter((c) => c === "order").length === 2, cues());

  // 相手が切れたら、再開できる
  await push({ type: "session.closed", reason: "expired" });
  check("切れたら「再開する」が出る", await until(() => page.locator("#resume").isVisible()), await status());
  check("画面のエラーがない", errors.length === 0, errors);
  await browser.close();
  server.close();
  console.log(failed ? `# fail ${failed}` : "# all ok");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
