// ロボット版の顔の絵を、ゲームのキャラクターから書き出す（320×240）。
// Mac の控え（public/img/robot）とスタックちゃん本体（rdk/CourtWifi/art.h）は、同じ絵を使う。
// 使い方: NODE_PATH=<playwright の node_modules> node tools/robot-art.cjs （Noto Sans CJK JP が必要）
const { chromium } = require("playwright");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, ".."), out = path.join(root, "public/img/robot");
const img = (n) => `data:image/png;base64,${fs.readFileSync(path.join(root, "public/img", `${n}.png`)).toString("base64")}`;
const pic = (n, w, l, t, extra = "") => `<img src="${img(n)}" style="width:${w}px;left:${l}px;top:${t}px;${extra}">`;
const text = (s, size, l, t, cls = "", stroke = 12) => `<div class="t ${cls}" style="font-size:${size}px;left:${l}px;top:${t}px;-webkit-text-stroke-width:${stroke}px">${s}</div>`;
const judge = pic("tanuki", 440, -61, -10), pair = pic("ponko", 300, -62, 4, "clip-path:inset(0 26% 0 0);") + pic("konta", 300, 106, 2);
const penalty = text("罰ゲーム", 30, 14, 14, "gold", 9);
const SCENES = {
  idle: ["court", judge],
  talk: ["court", judge + '<div class="m"></div>'],
  count0: ["p", pic("ponko", 390, -110, 0)],
  count1: ["k", pic("konta", 430, -128, -4)],
  count2: ["court", pic("tanuki", 400, -120, 0)],
  score: ["court", `${pair}<div class="shade"></div>`],
  quiet: ["r", pic("tanuki", 330, -5, -8) + text("静粛に！", 62, 32, 166)],
  win0: ["g", pic("ponko", 350, -14, -10) + text("原告の勝ち！", 48, 18, 180, "gold")],
  win1: ["g", pic("konta", 380, -30, -6) + text("被告の勝ち！", 48, 18, 180, "gold")],
  win2: ["g", pic("tanuki", 330, -5, -8) + text("引き分け！", 54, 32, 174, "gold")],
  spin0: ["p", pic("ponko", 330, -5, -4) + penalty],
  spin1: ["k", pic("panic", 300, 10, -10) + penalty],
  spin2: ["court", pair + penalty],
};
const PENALTIES = ["変顔", "ゾウのまね", "ほめる", "ロボット", "オペラ", "早口言葉", "おしりで名前", "ずっと笑顔", "ハグ", "タヌキ", "ポーズ", "なかよし"];
const css = `*{box-sizing:border-box}body{margin:0;font-family:"Noto Sans CJK JP";font-weight:900}
.s{width:320px;height:240px;position:relative;overflow:hidden}.s img{position:absolute;z-index:1}
.bg:before{content:"";position:absolute;inset:0;background:repeating-conic-gradient(from 4deg at 50% 55%,#ffffff2e 0 7deg,#fff0 7deg 20deg)}
.bg:after{content:"";position:absolute;inset:0;background:radial-gradient(#0000002b 1.3px,#0000 1.6px) 0 0/7px 7px}
.court{background:linear-gradient(100deg,#ef1f5b 0 49.6%,#1a8df0 50.4%)}.p{background:linear-gradient(135deg,#ff2f6d,#c50f4b)}.k{background:linear-gradient(135deg,#25a6ff,#0a4fc4)}
.g{background:linear-gradient(135deg,#ffe14a,#ff9d1c)}.r{background:linear-gradient(135deg,#e3202c,#7c0719)}
.t{position:absolute;z-index:3;white-space:nowrap;line-height:1;color:#fff;-webkit-text-stroke:12px #160f2e;paint-order:stroke fill;transform:rotate(-4deg)}.gold{color:#ffd937}
.shade{position:absolute;z-index:2;inset:144px 0 0;background:linear-gradient(#160f2e00,#160f2ee8 40%)}
.m{position:absolute;z-index:2;left:138px;top:180px;width:38px;height:24px;overflow:hidden;background:#b4123b;border:4px solid #2a1512;border-radius:45% 45% 50% 50%}
.m:after{content:"";position:absolute;left:18%;right:18%;bottom:0;height:42%;background:#ff7d93;border-radius:50% 50% 45% 45%}
.d{display:grid;place-items:center;line-height:1;color:#fff;-webkit-text-stroke:20px #160f2e;paint-order:stroke fill;font-size:190px;width:136px;height:204px;transform:rotate(-4deg)}
.d.small{font-size:70px;width:56px;height:80px;-webkit-text-stroke-width:12px}
.card{width:304px;height:84px;padding:4px;display:grid}.card div{background:#fff;border:6px solid #160f2e;border-radius:12px;display:grid;place-items:center;font-size:42px;color:#160f2e;white-space:nowrap}`;
(async () => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 320, height: 240 } });
  const files = [];
  const save = async (name, html, clip, type) => {
    await page.setContent(`<style>${css}</style>${html}`);
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
    const file = `${name}.${type === "jpeg" ? "jpg" : "png"}`;
    await page.screenshot({ path: path.join(out, file), clip, type, omitBackground: type === "png", ...(type === "jpeg" && { quality: 88 }) });
    files.push([name, file]);
  };
  for (const [name, [bg, body]] of Object.entries(SCENES)) if (name !== "talk") await save(name, `<div class="s bg ${bg}">${body}</div>`, { x: 0, y: 0, width: 320, height: 240 }, "jpeg");
  for (const [name, key] of [["mouth0", "idle"], ["mouth1", "talk"]]) await save(name, `<div class="s bg court">${SCENES[key][1]}</div>`, { x: 132, y: 174, width: 50, height: 36 }, "png");
  for (let n = 0; n < 10; n++) {
    await save(`big${n}`, `<div class="d">${n}</div>`, { x: 0, y: 0, width: 136, height: 204 }, "png");
    await save(`small${n}`, `<div class="d small">${n}</div>`, { x: 0, y: 0, width: 56, height: 80 }, "png");
  }
  for (const [i, name] of PENALTIES.entries()) await save(`card${i}`, `<div class="card"><div>${name}</div></div>`, { x: 0, y: 0, width: 304, height: 84 }, "png");
  await browser.close();
  // 本体用：同じファイルの中身をそのまま並べる
  const arrays = files.map(([name, file]) => {
    const data = fs.readFileSync(path.join(out, file));
    return `static const uint8_t art_${name}[]={${[...data].join(",").replace(/((?:\d+,){32})/g, "$1\n")}};`;
  });
  const list = (prefix, n) => `{${Array.from({ length: n }, (_, i) => `ART(${prefix}${i})`).join(",")}}`;
  fs.writeFileSync(path.join(root, "rdk/CourtWifi/art.h"), `// tools/robot-art.cjs が作る。手で直さない
#pragma once
#include <stddef.h>
#include <stdint.h>
${arrays.join("\n")}
struct Art { const uint8_t* data; size_t size; };
#define ART(name) {art_##name,sizeof(art_##name)}
static const Art ART_IDLE=ART(idle),ART_SCORE=ART(score),ART_QUIET=ART(quiet);
static const Art ART_COUNT[]=${list("count", 3)},ART_WIN[]=${list("win", 3)},ART_SPIN[]=${list("spin", 3)},ART_MOUTH[]=${list("mouth", 2)};
static const Art ART_BIG[]=${list("big", 10)},ART_SMALL[]=${list("small", 10)},ART_CARD[]=${list("card", PENALTIES.length)};
#undef ART
`);
  const total = files.reduce((n, [, f]) => n + fs.statSync(path.join(out, f)).size, 0);
  console.log(`${files.length} 枚 ${Math.round(total / 1024)} KB`);
})();
