import { test } from "node:test";
import assert from "node:assert/strict";
import { Conversation, Pace, cameraCue } from "../public/listening.js";
import { listenVerdict } from "../src/listening.js";
import worker from "../src/worker.js";

const cue = (l,r="still") => ({fresh:true,seats:[l,r]});
const mock = async ({statement}) => statement ? { feeling:statement } : {action:"一緒に見る。"};

test("silence and a stable face never transfer the floor", () => {
  const c = new Conversation();
  c.edit("えっと、好きだけど。",0);
  c.camera(cue("moving"),100);
  c.camera(cue("still"),300);
  c.camera(cue("still"),3300);
  assert.equal(c.phase,"listen");
  c.edit("一緒に見たかった。",4000);
  c.camera(cue("still"),4200);
  c.camera({fresh:false},7100);
  c.camera(cue("still"),7500);
  assert.equal(c.phase,"listen");
  c.camera(cue("still"),10100);
  assert.equal(c.phase,"check");
  c.camera(cue("moving"),10300);
  assert.equal(c.phase,"listen");
  c.camera(cue("still"),10400);
  c.camera(cue("still"),20000);
  assert.equal(c.phase,"listen");
  assert.equal(c.seat,0);
  assert.equal(cameraCue(cue("moving","moving"),0),"overlap");
  assert.equal(cameraCue(cue("still","moving"),1),"moving");
});
test("a correction wins over a late response", async () => {
  const c = new Conversation();
  c.edit("古い話",1);
  let resolve;
  const job = c.finish(()=>new Promise(r=>{resolve=r}));
  c.edit("一緒に見たかった",2);
  resolve({feeling:"古い話"});
  await job;
  assert.equal(c.phase,"listen");
  assert.equal(c.summary,"");
  await c.finish(mock);
  c.pause();
  await c.accept(mock);
  assert.equal(c.seat,0);
  c.paused = false;
  await c.accept(mock);
  assert.deepEqual(c.feelings,["一緒に見たかった"]);
  assert.equal(c.seat,1);
});
test("manual fallback and two approvals for the same offer", async () => {
  const c = new Conversation();
  for (const draft of ["寂しかった","驚いた"]) {
    c.edit(draft,1);
    await c.finish(async()=>{throw Error("offline")});
    await c.accept(mock);
    assert.equal(c.phase,"review");
    c.summary = draft;
    await c.accept(mock);
  }
  c.agree(1);
  assert.equal(c.consent,0);
  c.agree(0); c.agree(0);
  assert.equal(c.consent,1);
  c.changeAction("ひとつ。ふたつ。");
  c.agree(0);
  assert.equal(c.consent,0);
  c.changeAction("次は一緒に見よう");
  c.agree(1); c.agree(0);
  assert.equal(c.phase,"offer");
  c.agree(1);
  assert.equal(c.phase,"done");
});
test("a short spike and one long packet are insufficient", () => {
  const p = new Pace();
  for(let i=0;i<25;i++) assert.equal(p.level(.12,100*i),false);
  assert.equal(p.level(.8,2600),false);
  for(let i=1;i<=19;i++) p.level(.12,2600+100*i);
  assert.equal(p.level(.12,4700),false);
  for(let i=0;i<19;i++) assert.equal(p.level(.8,6000+100*i),false);
  assert.equal(p.level(.8,7900),true);
  assert.equal(p.text("あ".repeat(60),0),false);
  const fast = new Pace();
  let pause = false;
  for(let i=0;i<6;i++) pause = fast.text("あ".repeat(10),1000*i);
  assert.equal(pause,true);
});
test("Worker drops scoring, extra keys, empty records and multiple actions", async () => {
  const payload = {feelings:["楽しみだった","知らなかった"]};
  for (const action of ["有罪","二人の勝ち","片付けよう。掃除しよう。","罰ゲーム"]) {
    assert.deepEqual(await listenVerdict(payload,async()=>({action})),{});
  }
  assert.deepEqual(await listenVerdict(payload,async()=>({action:"一緒に見る",winner:"X"})),{action:"一緒に見る"});
  assert.deepEqual(await listenVerdict({feelings:[""]},()=>assert.fail()),{});
});
test("the actual verdict route skips the panel, precedent store and penalty path", async t => {
  const realFetch = globalThis.fetch;
  t.after(()=>{globalThis.fetch=realFetch});
  let calls = 0;
  globalThis.fetch = async (url,options) => {
    ++calls;
    assert.match(url,/generateContent$/);
    assert.equal(JSON.parse(options.body).contents[0].parts[0].text,'["寂しかった"]');
    return Response.json({candidates:[{content:{parts:[{text:'{"feeling":"寂しかった","winner":"X"}'}]}}]});
  };
  const request = new Request("https://court.test/api/verdict",{
    method:"POST", headers:{"x-passphrase":"local-test"},body:JSON.stringify({mode:"listen", statement:"寂しかった"}),
  });
  const response = await worker.fetch(request,{LOGIN_PASSPHRASE:"local-test"});
  assert.deepEqual(await response.json(),{feeling:"寂しかった"});
  assert.equal(calls,1);
});

test("real Live message handler ignores model verdict, handles corrections, stops on close", async () => {
  const ui = new Map();
  globalThis.location = {hash:""};
  globalThis.window = {};
  globalThis.document = { getElementById(id) {
    if (!ui.has(id)) ui.set(id,{dataset:{},focus(){}});
    return ui.get(id);
  }, body:{classList:{remove(){}}} };
  const $ = id => document.getElementById(id);
  let ws;
  globalThis.WebSocket = class {
    constructor(){ ws=this; }
    close(){ this.closed = true; }
  };
  const {listenTogether} = await import("../public/listening-view.js");
  let closed = false;
  const sent = [];
  const api = async (path, body) => {
    if (path === "/api/token") return {token:"fake",model:"fake"};
    sent.push(body);
    return mock(body);
  };
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  listenTogether({api, onStage(){}, closeCourt(){closed=true;}});
  await wait(0);
  const incoming = input => ws.onmessage({data:JSON.stringify(input)});
  const hear = text => incoming({serverContent:{inputTranscription:{text}}});
  await hear("昔の話");
  await incoming({serverContent:{turnComplete:true,outputTranscription:{text:"閉廷します"}},
    toolCall:{functionCalls:[{name:"call_judge"}]}});
  await wait(850);
  assert.equal(sent.length,0);
  await hear("言い直し");
  await hear("ます。");
  await wait(850);
  assert.equal($("listenerText").value,"");
  await hear("寂しかった。ここまで。");
  await wait(850);
  assert.deepEqual(sent,[{mode:"listen",statement:"寂しかった。"}]);
  $("listenerRest").onclick();
  await hear("今は休憩中");
  $("listenerRest").onclick();
  await $("listenerOK").onclick();
  $("listenerText").value="驚いた";
  $("listenerText").oninput();
  await $("listenerOK").onclick();
  await $("listenerOK").onclick();
  assert.deepEqual(sent.at(-1),{mode:"listen",feelings:["寂しかった。","驚いた"]});
  await $("listenerOK").onclick();
  assert.equal(ws.closed,undefined);
  await $("listenerOK").onclick();
  assert.equal(ws.closed,true);
  assert.match($("listenerRecord").textContent,/今日の約束/);
  $("listenerExit").onclick();
  assert.equal(closed,true);
  assert.equal($("listenerRecord").textContent,"");
});
