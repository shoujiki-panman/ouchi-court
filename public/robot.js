// ロボット版（画面なし）：スタックちゃんの顔に何を出すかと、声だけで進めるための決まり。
// 顔の絵そのものは rdk/CourtWifi/face.h が本体で描く。drawRobotFace は、Mac で同じものを見るための控え。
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
    return this.show ?? (talking ? "t" : null);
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

const NAMES = ["変顔", "ゾウのまね", "ほめる", "ロボット", "オペラ", "早口言葉", "おしりで名前", "ずっと笑顔", "ハグ", "タヌキ", "ポーズ", "なかよし"];
export const SPIN_MS = 3300; // face.h の rouletteAt が止まるまで
export function drawRobotFace(g, show, look, t) {
  const kind = show?.[0], [a, b] = (show?.slice(1) ?? "").split("-").map(Number), side = { left: -1, right: 1 }[look] ?? 0;
  const text = (s, x, y, size, color, align = "center") => {
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.font = `700 ${size}px sans-serif`;
    g.fillText(s, x, y, 304);
  };
  const eyes = (y, r) => [-1, 1].forEach((s) => {
    const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    if (!r) {
      g.strokeStyle = "#fff"; g.lineWidth = 6; g.beginPath();
      g.moveTo(160 + s * 58 - 19, y + 6); g.lineTo(160 + s * 58, y - 10); g.lineTo(160 + s * 58 + 19, y + 6); g.stroke();
      return dot(160 + s * 78, y + 31, 7, "#ff52c5");
    }
    dot(160 + s * 58, y, r, "#fff");
    dot(160 + s * 58 + side * 11, y, 15, "#000");
    dot(160 + s * 58 + side * 11 + 4, y - 5, 4, "#fff");
  });
  g.fillStyle = kind === "q" ? "#bd1c18" : "#000";
  g.fillRect(0, 0, 320, 240);
  if (kind === "n") return text(String(a), 160, 128, 190, a <= 3 ? "#ff6563" : "#fff");
  if (kind === "s") {
    [["原告", a, "#ff4d7b"], ["被告", b, "#39b2ff"]].forEach(([who, n, color], i) => {
      const y = 66 + i * 108;
      g.fillStyle = color;
      g.fillRect(8, y - 48, 304, 96);
      text(who, 26, y, 38, "#fff", "left");
      text(String(n), 296, y, 70, "#fff", "right");
    });
    return;
  }
  if (kind === "r") {
    const done = t >= SPIN_MS;
    text("罰ゲーム", 160, 42, 38, "#ffd631");
    g.fillStyle = done ? "#ffd631" : "#222";
    g.fillRect(8, 78, 304, 112);
    return text(NAMES[done ? a : (a + Math.floor(t / 110)) % 12], 160, 134, 54, done ? "#000" : "#fff");
  }
  if (kind === "w") {
    eyes(62, 0);
    return text(["原告の勝ち！", "被告の勝ち！", "引き分け！"][a], 160, 168, 46, ["#ff4d7b", "#39b2ff", "#ffd631"][a]);
  }
  if (kind === "q") {
    eyes(74, 34);
    return text("静粛に！", 160, 176, 64, "#fff");
  }
  eyes(107, 28);
  g.fillStyle = "#fff";
  g.beginPath();
  g.ellipse(160, 158, 17, kind === "t" ? (Math.floor(t / 130) % 2 ? 13 : 4) : 2, 0, 0, 7);
  g.fill();
}
