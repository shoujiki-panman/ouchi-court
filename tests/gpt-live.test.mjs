import { test } from "node:test";
import assert from "node:assert/strict";
import { pickVoice, silenceMs, wantsRedo } from "../public/voice-mode.js";
import { sessionBody, openGptLive } from "../src/gpt-live.mjs";
import { GptLive } from "../public/gpt-live.js";
import worker from "../src/worker.js";

const at = (hostname, search = "") => ({ hostname, search });
const store = (v) => ({ getItem: () => v });

test("公開中の画面は、保存された値があっても Gemini のまま", () => {
  assert.equal(pickVoice(at("ouchi-court.panman.workers.dev"), store("gpt")), "gemini");
  assert.equal(pickVoice(at("127.0.0.1"), store("gpt")), "gpt");
  assert.equal(pickVoice(at("127.0.0.1"), store("constructor")), "gemini");
  assert.equal(pickVoice(at("127.0.0.1", "?voice=gemini-wait"), store("gpt")), "gemini-wait");
  assert.deepEqual([silenceMs("versus", "gemini"), silenceMs("versus", "gemini-wait"), silenceMs("solo", "gemini")], [1300, 3500, 2500]);
});

test("言い直しの合図は、言い切ったときだけ", () => {
  for (const s of ["言い直します", "えっと言い直します。", "プリンを、言い直す", "やっぱり言い直す", "最初から言い直す！", "言い直させてください"]) assert.ok(wantsRedo(s), s);
  for (const s of ["妹が言い直すのはずるい", "言い直しますって言ったのに", "プリンを食べた", "何回も言い直した"]) assert.ok(!wantsRedo(s), s);
});

const input = { sdp: "v=0", instructions: "司会", opening: "開廷してください。" };
test("待ち方・モデル・道具はサーバーが決め、ブラウザからは変えられない", () => {
  const { session, transport } = sessionBody({ ...input, model: "other", speech_eagerness: "high", store: true });
  assert.equal(session.model, "gpt-live-1.2");
  assert.equal(session.speech_eagerness, "low");
  assert.equal(session.store, false);
  assert.deepEqual(session.delegation.responses.tools.map((t) => t.name), ["call_judge", "investigate"]);
  assert.deepEqual(transport, { type: "webrtc", sdp: "v=0" });
  assert.throws(() => sessionBody({ ...input, sdp: "" }), /sdp/);
  assert.throws(() => sessionBody({ ...input, instructions: "あ".repeat(12001) }), /instructions/);
});

test("鍵がなければ呼ばない。失敗しても、OpenAI のエラー文は画面に出さない", async () => {
  await assert.rejects(openGptLive("", input, () => assert.fail("呼んではいけない")), { status: 503 });
  const bad = async () => Response.json({ error: { code: "invalid_api_key", message: "Incorrect key sk-secret" } }, { status: 401 });
  await assert.rejects(openGptLive("k", input, bad), (e) => e.status === 502 && /invalid_api_key/.test(e.message) && !/sk-secret/.test(e.message));
});

test("公開中の Worker は、合言葉がなければ GPT-Live を開かない", async () => {
  const req = (h) => new Request("https://x/api/gpt-live", { method: "POST", headers: h, body: JSON.stringify(input) });
  assert.equal((await worker.fetch(req({}), { LOGIN_PASSPHRASE: "p", OPENAI_API_KEY: "k" }, {})).status, 403);
  assert.equal((await worker.fetch(req({}), { OPENAI_API_KEY: "k" }, {})).status, 403);
});

function live(on = {}) {
  const sent = [];
  const l = Object.assign(Object.create(GptLive.prototype), {
    on, speaker: {}, seq: 0, calls: new Map(), batch: [], seen: new Set(), quiet: false, accept: true,
    speaking: false, lastOut: -Infinity, lastTalk: 0, sentAt: -Infinity, started: true,
    dc: { readyState: "open", send: (s) => sent.push(JSON.parse(s)) },
  });
  return { l, sent };
}
const wrap = (event) => ({ type: "response.event", event });
const fn = (call_id) => wrap({ type: "response.output_item.done", item: { type: "function_call", call_id, name: "call_judge", arguments: '{"summary":"プリン"}' } });

test("道具は裏方の返事が終わってから1回だけ動き、結果がそろったら続きを頼む", () => {
  const got = [];
  const { l, sent } = live({ toolCall: (c) => got.push(...c) });
  l.receive(fn("a"));
  l.receive(fn("a"));
  assert.equal(got.length, 0);
  l.receive(wrap({ type: "response.completed" }));
  assert.deepEqual(got, [{ id: "a", name: "call_judge", args: { summary: "プリン" } }]);
  assert.ok(l.blocked);
  l.toolResponse([{ id: "a", response: { result: "判決" } }]);
  assert.ok(!l.blocked);
  assert.deepEqual(sent.map((e) => e.type), ["response.item.create", "response.create"]);
  assert.equal(sent[0].item.call_id, "a");
});

test("長い知らせは分けて送り、指示は最後の1つだけ。黙って渡す知らせは話させない", () => {
  const { l, sent } = live();
  l.send({ clientContent: { turns: [{ parts: [{ text: "あ".repeat(800) }] }], turnComplete: true } });
  assert.deepEqual(sent.map((e) => e.type), ["session.thinking.append", "session.thinking.append", "session.instructions.append"]);
  sent.length = 0;
  l.send({ clientContent: { turns: [{ parts: [{ text: "名前の訂正" }] }], turnComplete: false } });
  assert.deepEqual(sent.map((e) => e.type), ["session.thinking.append"]);
});

test("番の終わりは、声と書き起こしが止まってから一度だけ知らせる", () => {
  let ends = 0;
  const { l } = live({ turnComplete: () => ends++, audio: () => true });
  l.output(1000);
  l.lastTalk = 1000;
  l.tick(1500);
  assert.equal(ends, 0);
  l.tick(2000);
  l.tick(3000);
  assert.equal(ends, 1);
});

test("5分だれも話さなければ、自分で閉じる", () => {
  const closed = [];
  const { l, sent } = live({ closed: (e) => closed.push(e.reason) });
  l.tick(299000);
  assert.equal(closed.length, 0);
  l.tick(301000);
  l.tick(302000);
  assert.equal(closed.length, 1);
  assert.equal(sent.at(-1).type, "session.close");
});
