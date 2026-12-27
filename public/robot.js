// ロボット版（画面なし）：スタックちゃんの顔に何を出すかと、声だけで進めるための決まり。
// 絵は tools/robot-art.cjs がゲームのキャラクターから書き出す。本体は rdk/CourtWifi/face.h、Mac の控えは drawRobotFace が、同じ絵を並べる。
export const ROBOT_RULES = `声だけの進行（ほかの決まりより優先する）:
- 画面はない。「見て」「画面」「ボタン」「カメラに見せて」と言わない。
- 次に話す人は、必ず名前で呼ぶ。
- 各ラウンドで被告が答えたら、一言だけ受けて止まる。次の人に振らず、次のラウンドも始めない。点数の知らせが来たら、点数を読み上げてから次のラウンドを始める。
- 最後の被告が答えたら「そこまで！」とだけ言って止まる。判決は裁判長が言う。`;

// 顔に出すもの。hold ミリ秒で消える（null = 次に変えるまで）
export class RobotFace {
  show = null;
  until = Infinity;
  put(show, now, hold = null) {
    this.show = show;
    this.until = hold === null ? Infinity : now + hold;
  }
  // 数字・点数などが出ていないときは、話している間だけ口を動かす
  at(now, talking) {
    if (this.show && now >= this.until) this.show = null;
    return this.show ?? (talking ? "t" : "i");
  }
}

export const points = (a, b) => `s${Math.min(999, a)}-${Math.min(999, b)}`;

// 裁判長が声で言う判決。点数と勝ち負けは、画面の代わりに必ず先に言う
export function spokenVerdict({ totals, result, names, speech }) {
  const role = ["原告", "被告"], who = (i) => (names[i] === role[i] ? role[i] : `${role[i]}、${names[i]}さん`);
  const score = `${totals[0]}対${totals[1]}`;
  return `判決！ ${score}で、${result < 0 ? "引き分け" : `${who(result)}の勝ち`}！ ${String(speech ?? "").replace(/^判決を言い渡します[。、]?/, "")}`.trim();
}
export const spokenPenalty = (who, p) =>
  `罰ゲームは、${who === "二人" ? "ふたりとも" : `${who}さん`}！ ${p.text.replace(/（.*?）/g, "")}！${p.seconds ? " よーい、スタート！" : ""}`;

export const SPIN_MS = 3300; // face.h の rouletteAt が止まるまで
const CARDS = 12, art = new Map();
const picture = (name) => {
  if (!art.has(name)) art.set(name, Object.assign(new Image(), { src: `img/robot/${name}` }));
  return art.get(name);
};
// 使う絵を先に読んでおく
export function loadRobotArt() {
  ["idle", "score", "quiet", ...[0, 1, 2].flatMap((i) => [`count${i}`, `win${i}`, `spin${i}`])].forEach((n) => picture(`${n}.jpg`));
  ["mouth0", "mouth1", ...Array.from({ length: 10 }, (_, i) => [`big${i}`, `small${i}`]).flat(), ...Array.from({ length: CARDS }, (_, i) => `card${i}`)].forEach((n) => picture(`${n}.png`));
}
// face.h の drawFace と同じ置き方
export function drawRobotFace(g, show, t) {
  const kind = show[0], [a, b] = show.slice(1).split("-").map(Number);
  const put = (name, x, y, scale = 1) => {
    const im = picture(name);
    if (im.complete && im.naturalWidth) g.drawImage(im, x, y, im.naturalWidth * scale, im.naturalHeight * scale);
  };
  const digits = (set, value, cx, y, step, scale) => [...String(value)].forEach((d, i, all) => put(`${set}${d}.png`, cx - (step * all.length) / 2 + step * i, y, scale));
  put(`${{ n: `count${b}`, s: "score", r: `spin${b}`, w: `win${a}`, q: "quiet" }[kind] ?? "idle"}.jpg`, 0, 0);
  if (kind === "t") put(`mouth${1 - (Math.floor(t / 130) % 2)}.png`, 132, 174);
  if (kind === "n") a < 10 ? digits("big", a, 242, 14, 136, 1) : digits("big", a, 236, 56, 76, 0.62);
  if (kind === "s") {
    digits("small", a, 72, 156, 42, 1);
    digits("small", b, 246, 156, 42, 1);
  }
  if (kind === "r") put(`card${t >= SPIN_MS ? a : (a + Math.floor(t / 110)) % CARDS}.png`, 8, 148);
}
