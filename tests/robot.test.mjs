import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PUNISHMENTS } from "../public/punishments.js";
import { RobotFace, points, spokenPenalty, spokenVerdict } from "../public/robot.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
test("ルーレットの札は、罰ゲームの一覧と同じ数・同じ順番", () => {
  const cards = [...read("../tools/robot-art.cjs").match(/PENALTIES = \[(.*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const words = { henkao: "変顔", zou: "ゾウのまね", homeru: "ほめる", robot: "ロボット", opera: "オペラ", hayakuchi: "早口言葉", oshiri: "おしりで名前", egao: "ずっと笑顔", hug: "ハグ", tanuki: "タヌキ", statue: "ポーズ", kotowaza: "なかよし" };
  assert.deepEqual(PUNISHMENTS.map((p) => words[p.id]), cards);
  assert.ok(readFileSync(new URL(`../public/img/robot/card${cards.length - 1}.png`, import.meta.url)).length);
});
test("本体と Mac の控えは、同じ絵ファイルを使う", () => {
  const h = read("../rdk/CourtWifi/art.h");
  for (const [name, file] of [["idle", "idle.jpg"], ["big5", "big5.png"], ["card11", "card11.png"]]) {
    const inside = h.split(`art_${name}[]={`)[1].split("}")[0].split(",").map(Number);
    assert.deepEqual(Buffer.from(inside), readFileSync(new URL(`../public/img/robot/${file}`, import.meta.url)));
  }
});
test("数字や点数は時間で消え、話している間だけ口が動く", () => {
  const f = new RobotFace();
  assert.equal(f.at(0, true), "t");
  f.put("n5-0", 0, 1300);
  assert.equal(f.at(1200, true), "n5-0");
  assert.equal(f.at(1300, true), "t");
  assert.equal(f.at(1300, false), "i");
  assert.equal(points(1200, 40), "s999-40");
});
test("判決と罰ゲームは、聞くだけで分かる", () => {
  assert.equal(spokenVerdict({ totals: [80, 50], result: 0, names: ["アオ", "被告"], speech: "判決を言い渡します。半分こ。" }), "判決！ 80対50で、原告、アオさんの勝ち！ 半分こ。");
  assert.equal(spokenVerdict({ totals: [20, 20], result: -1, names: ["原告", "被告"] }), "判決！ 20対20で、引き分け！");
  assert.equal(spokenPenalty("二人", PUNISHMENTS[7]), "罰ゲームは、ふたりとも！ 10秒間ずっと笑顔でいる！ よーい、スタート！");
});
