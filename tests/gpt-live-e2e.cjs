// 「ふたりで対戦」を GPT-Live で通す。OpenAI の代わりに、2つ目のページが WebRTC の相手をする（外へは出ない・鍵も使わない）。
// 使い方: NODE_PATH=<playwright が入っている node_modules> node tests/gpt-live-e2e.cjs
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
  const errors = [], calls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/*", async (r) => {
    const name = new URL(r.request().url()).pathname;
    calls.push({ name, body: r.request().postDataJSON() });
    if (name === "/api/gpt-live") return r.continue();
    if (name === "/api/verdict") { await sleep(1500); return r.fulfill({ json: { speech: "判決を言い渡します。半分こにしなさい。", winner: "draw", stamp: "和解", who: "二人", panel: [], sentence: "握手" } }); }
    return r.fulfill({ status: 503, json: { error: "stubbed" } });
  });
  await page.goto("http://127.0.0.1:8899/?debug");
  check("手元の画面には、声の選択が出る", await page.locator("#voicePick").isVisible());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.selectOption("#voicePick", "gpt");
  await page.reload();
  check("選んだ声を覚えている", (await page.inputValue("#voicePick")) === "gpt");
  await page.click("#open");
  const status = () => page.locator("#status").textContent();
  check("接続して、マイクが始まる", await until(async () => /マイク ON/.test(await status()), 15000), await status());
  check("鍵はサーバーだけが使い、ブラウザの通信には出ない", auth === "Bearer sk-test-not-real" && !JSON.stringify(calls).includes("sk-test"));
  check("Gemini のトークンは取りに行かない", !calls.some((c) => c.name === "/api/token"));
  check("待つ設定と、待ち方の決まりが届く", request?.session.speech_eagerness === "low" && request.session.instructions.includes("黙っているだけでは番を終わりにしない"));
  check("開廷の一言を頼んである", request?.session.input[0].content[0].text === "開廷してください。");
  check("子ども側の声が相手に届く", (await ai.evaluate(() => micPeak(2500))) > 0.01);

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

  // 考えて黙っても、画面は何も急かさない
  await clear();
  await heard("わたしのプリンを、えっと");
  await sleep(6000);
  check("6秒黙っても、催促も番の交代も送らない", (await got()).length === 0, await got());
  await heard("妹が食べた。言い直します");
  const redo = await until(async () => (await got()).find((e) => e.type === "session.instructions.append"));
  check("言い直しが、同じ人の話を聞く指示になる", /直前の発言は取り消し/.test(redo?.content ?? ""), redo);
  check("取り消した発言は、記録に残らない", !/妹が食べた/.test(await page.locator("#log").textContent()), await page.locator("#log").textContent());
  await heard("プリンは二人で分ける約束だった。");
  check("言い直した発言は、記録に残る", await until(async () => /分ける約束/.test(await page.locator("#log").textContent())));

  // 一時停止
  await tone(0.4);
  await until(async () => (await state()).busy);
  await page.click("#pauseBtn");
  await sleep(700);
  check("一時停止中は、書記官の声も止まる", (await state()).sound < 0.03, await state());
  await tone(0);
  check("一時停止中は、マイクの声を送らない", (await ai.evaluate(() => micPeak(2500))) < 0.005);
  await page.click("#pauseBtn");
  check("再開すると、また届く", (await ai.evaluate(() => micPeak(2500))) > 0.01);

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

  // 判決ボタン
  await clear();
  await page.click("#verdictBtn");
  check("判決ボタンで、合議が直接始まる", await until(() => calls.some((c) => c.name === "/api/verdict")));
  await sleep(500);
  check("合議中は、マイクの声を送らない", (await ai.evaluate(() => micPeak(600))) < 0.005);
  await said("えーと判決は");
  await sleep(300);
  check("合議中の書記官のことばは、画面に出さない", !/えーと判決は/.test(await page.locator("#log").textContent()));
  const after = await until(async () => (await got()).find((e) => /これにて閉廷/.test(e.content ?? "")), 40000);
  check("判決のあと、締めの指示が届く", !!after, await status());
  check("判決は1回だけ", calls.filter((c) => c.name === "/api/verdict").length === 1);

  // 相手が切れたら、再開できる
  await push({ type: "session.closed", reason: "expired" });
  check("切れたら「再開する」が出る", await until(() => page.locator("#resume").isVisible()), await status());
  check("画面のエラーがない", errors.length === 0, errors);
  await browser.close();
  server.close();
  console.log(failed ? `# fail ${failed}` : "# all ok");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
