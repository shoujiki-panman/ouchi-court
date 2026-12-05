// QA探査: おうち裁判の画面をいろいろな幅で開き、見た目の不具合を機械的に探す（架空データ・外へは出ない）。
// public/ をこの PC から配り、/api/* は止める（tests/seat.cjs と同じやり方）。
//
// 使い方:
//   NODE_PATH=<playwright が入っている node_modules> node factory/qa/probe.cjs [--widths 320,360,390,768] [--screen intro,topics] [--json] [--shots DIR] [--root DIR]
//
// 見つけるもの:
//   - page-overflow : ページ全体が横にはみ出して、横スクロールが出る
//   - clipped       : 要素の中身が箱からはみ出して切れている（scrollWidth > clientWidth で overflow が hidden）
//   - offscreen     : 見えているはずの要素が画面の左右の外に出ている
//   - wrap-1char    : 行の最後の1文字だけが次の行に折り返されている（「ぺたぺ／た」型）
//   - page-error    : JS のエラー
// 見つからなければ終了コード 0、見つかれば 1。
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const ROOT = path.resolve(opt("root", path.join(__dirname, "..", "..")));
const PUBLIC = path.join(ROOT, "public");
const WIDTHS = opt("widths", "320,360,390,768").split(",").map(Number);
const SCREENS = opt("screen", "intro,topics").split(",");
const SHOTS = opt("shots", "");
const AS_JSON = args.includes("--json");
const ORIGIN = "http://court.test";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".svg": "image/svg+xml", ".json": "application/json" };

// /api/topics だけは架空のお題を返す（お題の画面を開くため）。ほかの /api は止める。
const FAKE_TOPICS = {
  topics: [
    { motion: "夏休みはもっと長いほうがいい？", background: "定番のお題", detail: "長いほうが遊べる？それとも今のままがいい？", source: null },
    { motion: "給食にデザートを毎日つけるべき？", background: "定番のお題", detail: "毎日あるとうれしい？それとも特別な日だけ？", source: null, fresh: true },
    { motion: "宿題はタブレットだけにするべき？", background: "定番のお題", detail: "紙のノートはもういらない？", source: null },
    { motion: "ペットを飼うなら犬と猫どっち？", background: "定番のお題", detail: "散歩が楽しい犬？気ままな猫？", source: null },
  ],
};

async function serve(ctx) {
  await ctx.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === "/api/topics") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(FAKE_TOPICS) });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "stubbed" }) });
    const file = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const full = path.join(PUBLIC, file);
    if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(full)] ?? "application/octet-stream", body: fs.readFileSync(full) });
  });
}

// ページの中で見た目を調べる
function inspect() {
  const out = [];
  const vw = document.documentElement.clientWidth;
  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) out.push({ kind: "page-overflow", target: "document", detail: `scrollWidth ${sw}px > viewport ${vw}px` });

  const label = (el) => {
    if (el.id) return `#${el.id}`;
    let p = el, chain = [];
    while (p && p !== document.body && chain.length < 3) {
      chain.unshift(p.id ? `#${p.id}` : p.tagName.toLowerCase() + (p.classList.length ? "." + [...p.classList].join(".") : ""));
      if (p.id) break;
      p = p.parentElement;
    }
    return chain.join(" > ");
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const textOf = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();

  for (const el of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "PRE", "VIDEO", "INPUT"].includes(el.tagName)) continue;
    if (!visible(el)) continue;
    // 親が見えていなければ飛ばす
    let hidden = false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (!visible(p)) { hidden = true; break; }
    if (hidden) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const txt = textOf(el);

    // 画面の左右の外
    if (txt && (r.right > vw + 2 || r.left < -2) && cs.position !== "fixed") {
      out.push({ kind: "offscreen", target: label(el), detail: `left ${Math.round(r.left)} right ${Math.round(r.right)} / viewport ${vw}`, text: txt.slice(0, 40) });
    }
    // 箱の中で切れている
    if (txt && el.scrollWidth > el.clientWidth + 1 && /hidden|clip/.test(cs.overflowX + cs.overflow) && el.clientWidth > 0) {
      out.push({ kind: "clipped", target: label(el), detail: `content ${el.scrollWidth}px > box ${el.clientWidth}px`, text: txt.slice(0, 40) });
    }
    // 最後の1文字だけが次の行へ
    if (txt.length >= 3 && !txt.includes("\n")) {
      for (const node of el.childNodes) {
        if (node.nodeType !== 3 || node.textContent.trim().length < 3) continue;
        const s = node.textContent.trimEnd();
        const range = document.createRange();
        range.setStart(node, 0); range.setEnd(node, s.length);
        const rects = [...range.getClientRects()].filter((x) => x.width > 0);
        const lines = [...new Set(rects.map((x) => Math.round(x.top)))];
        if (lines.length < 2) continue;
        const lastTop = Math.max(...lines);
        // 最後の行に入っている文字数を数える
        let n = 0;
        for (let i = s.length - 1; i >= 0; i--) {
          const rr = document.createRange(); rr.setStart(node, i); rr.setEnd(node, i + 1);
          const b = rr.getClientRects()[0];
          if (!b || Math.round(b.top) !== lastTop) break;
          if (s[i].trim()) n++;
        }
        const lastChars = s.slice(-n);
        if (n === 1 && !/[。、！？!?）」』…ー]/.test(lastChars)) {
          out.push({ kind: "wrap-1char", target: label(el), detail: `最後の「${lastChars}」だけが ${lines.length} 行目に折り返し`, text: s.slice(0, 40) });
        }
      }
    }
  }
  return out;
}

async function openScreen(page, screen) {
  await page.goto(`${ORIGIN}/`);
  await page.waitForSelector("#solo", { timeout: 10000 });
  await page.waitForTimeout(300);
  if (screen === "topics") {
    await page.evaluate(() => document.querySelector("#solo").click());
    await page.waitForFunction(() => {
      const t = document.querySelector("#topics");
      return t && getComputedStyle(t).display !== "none" && t.textContent.trim().length > 0;
    }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const findings = [];
  for (const width of WIDTHS) {
    for (const screen of SCREENS) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: width < 600, hasTouch: width < 600 });
      // マイクは許可されたふりをする（ブラウザの外へは出ない）
      await ctx.addInitScript(() => {
        const silent = () => { const ac = new AudioContext(); const d = ac.createMediaStreamDestination(); return d.stream; };
        if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => silent();
      });
      await serve(ctx);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await openScreen(page, screen);
      const found = await page.evaluate(inspect);
      for (const e of errors) found.push({ kind: "page-error", target: "window", detail: e });
      for (const f of found) findings.push({ width, screen, ...f });
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: path.join(SHOTS, `${screen}-${width}.png`), fullPage: true });
      }
      await ctx.close();
    }
  }
  await browser.close();

  if (AS_JSON) console.log(JSON.stringify(findings, null, 2));
  else if (!findings.length) console.log("ok - 見た目の不具合は見つかりませんでした");
  else for (const f of findings) console.log(`not ok - [${f.width}px ${f.screen}] ${f.kind} ${f.target}: ${f.detail}${f.text ? `  「${f.text}」` : ""}`);
  process.exit(findings.length ? 1 : 0);
})();
