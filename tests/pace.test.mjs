import test from "node:test";
import assert from "node:assert/strict";
import { Order, PACE, Pace } from "../public/pace.js";

const run = (p, from, to, step = 200) => {
  const out = [];
  for (let t = from; t <= to; t += step) { const e = p.check(t); if (e) out.push([e, t]); }
  return out;
};
test("だまっていると、ヒント → パスの順に1回ずつ", () => {
  const p = new Pace();
  p.begin(1000);
  assert.deepEqual(run(p, 1000, 15000), [["hint", 7000], ["pass", 15000]]);
});
test("数字が出るのは、ヒントのあとの最後の5秒だけ", () => {
  const p = new Pace();
  p.begin(0);
  assert.equal(p.count(5900), null);
  p.check(6000);
  assert.equal(p.count(8900), null);
  assert.equal(p.count(9100), 5);
  assert.equal(p.count(13900), 1);
});
test("声が出たら数え直す。ヒントはくり返さない", () => {
  const p = new Pace();
  p.begin(0);
  p.check(6000);
  p.restart(13000);
  assert.deepEqual(run(p, 13000, 20800), []);
  assert.equal(p.check(21000), "pass");
});
test("書記官が話している間は進まない", () => {
  const p = new Pace();
  p.begin(0);
  p.check(2000);
  for (let t = 2200; t <= 9000; t += 200) p.hold(t);
  assert.equal(p.check(12800), null);
  assert.equal(p.check(13000), "hint");
});
test("「待って」で15秒のびる。ずっと音がしていても、番は終わる", () => {
  const p = new Pace();
  p.begin(0);
  p.more(1000);
  assert.equal(p.check(21900), null);
  assert.equal(p.check(22000), "hint");
  const noisy = new Pace();
  noisy.begin(0);
  let ended;
  for (let t = 0; t < 120000 && !ended; t += 200) if (!noisy.restart(t) && noisy.check(t) === "pass") ended = t;
  assert.ok(ended >= PACE.cap && ended <= PACE.cap + PACE.hint + PACE.pass + 400, String(ended));
});
test("割り込みは、相手の席だとはっきり分かったときだけ。続けて数えない", () => {
  const o = new Order(), feed = (seat, from, ms, turnFor = 5000) => { let n = 0; for (let t = from; t <= from + ms; t += 75) n = Math.max(n, o.sample(seat, 0, turnFor, t)); return n; };
  assert.equal(feed(-1, 0, 2000), 0, "分からない");
  assert.equal(feed(0, 3000, 2000), 0, "番の子");
  assert.equal(feed(1, 6000, 300), 0, "一瞬だけ");
  assert.equal(feed(-1, 6400, 75), 0);
  assert.equal(feed(1, 7000, 2000, 500), 0, "番が変わったすぐあと");
  assert.equal(feed(1, 10000, 3000), 1, "1回目は1度だけ");
  assert.equal(feed(1, 20000, 1000), 2);
});
