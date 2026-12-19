import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {PUNISHMENTS} from "../public/punishments.js";
import {addressedParty,selfNamedParty} from "../public/names.js";
import {Duel,duelHost,needsHelp,possibleName,wantsTime} from "../public/duel.js";

function fixture({failToken=false,delay=false}={}) {
  const ids=new Map(), sockets=[],audio=[],signals=[],listeners={},states=[];
  let permit;
  const el=()=>({style:{setProperty(){}},dataset:{},value:"",textContent:"",
    append(){},querySelector:()=>el(),setAttribute(){},removeAttribute(){},focus(){},
    classList:{contains(){return false},toggle(){},add(){},remove(){}}});
  const get=id=>{if(!ids.has(id))ids.set(id,el());return ids.get(id)};
  const scene={
    window:{},performance,document:{body:el(),createElement:el,getElementById:get,querySelectorAll:()=>[],querySelector:()=>null,
      addEventListener(k,f){listeners[k]=f}},URL,URLSearchParams,location:{search:"",hash:""},innerWidth:900,crypto:{randomUUID:()=>"id"},
    setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},requestAnimationFrame(){},
    localStorage:{getItem(){throw Error("blocked")},setItem(){throw Error("blocked")}},
    PUNISHMENTS, addressedParty, selfNamedParty, Duel, duelHost, needsHelp, possibleName, wantsTime,
    fetch:async path=>{if(failToken&&path==="/api/token")throw Error("offline");return {ok:true,json:async()=>({})}},
    activate(){},Speaker:class{ctx={state:"running"};play(b){audio.push(b)}stop(){}level(){return 0}clip(){}},
    Live:class{
      constructor(o){sockets.push(this);this.on=o.on;this.sent=[]}
      close(){} send(m){this.sent.push(m)} audio(b){this.sent.push(b)}
    },
    startMic:async cb=>{
      const stop=()=>signals.push("stop");
      stop.state=()=>"running";
      stop.resume=()=>signals.push("resume");
      stop.chunk=cb; states.push(stop);
      return delay ? new Promise(resolve=>{permit=()=>resolve(stop)}) : stop;
    },
    sfx:{fanfare(){},bgm:()=>({stop(){},loud(){},pause(){},resume(){},level(){},faster(){}})},
  };
  const source=readFileSync(new URL("../public/app.js",import.meta.url),"utf8").replace(/^import .*$/gm,"");
  vm.runInNewContext(source+"\nObject.assign(window,{openCourt,note,paused:()=>paused,duel:()=>duel,quiet:t=>quietCheck(performance.now()+t),quietNow:resetQuiet});",scene);
  return {get,sockets,states,audio,signals,scene,permit:()=>permit(),start:scene.window.openCourt};
}
test("connection failure leaves a visible retry and close option when storage is blocked",async()=>{
  const {get,start}=fixture({failToken:true});
  await start();
  assert.equal(get("resume").style.display,"inline-block");
  assert.equal(get("close").disabled,false);
  assert.match(get("status").textContent,/offline/);
});
test("disconnect while paused unpauses the next connection, includes testimony and drops old audio",async()=>{
  const {get,scene,start,sockets,states,audio}=fixture();
  await start();const first=sockets[0].on;await first.ready();
  scene.window.note("アオ","ごはんの時間だった");
  get("pauseBtn").onclick();
  assert.equal(scene.window.paused(),true);
  first.closed({code:1008,reason:"Session closed due to client inactivity."});
  assert.equal(get("resume").style.display,"inline-block");
  await get("resume").onclick();
  const second=sockets[1].on;await second.ready();
  assert.equal(scene.window.paused(),false);
  assert.match(JSON.stringify(sockets[1].sent),/ごはんの時間だった/);
  states[0].chunk("old");states[1].chunk("new");
  first.audio("old");second.audio("new");
  assert.deepEqual(audio,["new"]);
  assert.deepEqual(sockets[1].sent.slice(1),["new"]);
  assert.equal(get("resume").style.display,"none");
});
test("a mic permission result after disconnect releases the late stream",async()=>{
  const {start,sockets,signals,permit,get}=fixture({delay:true});
  await start();
  const opening=sockets[0].on.ready();
  sockets[0].on.closed({code:1006});
  permit();await opening;
  assert.deepEqual(signals,["stop"]);
  assert.equal(get("resume").style.display,"inline-block");
});
test("a slow court reading does not hold back the written verdict or lose the voice",async()=>{
  const {scene,get,audio,start}=fixture();
  await start();
  for(let i=0;i<6;i++)scene.duelPlay("昨日は"+i+"回も呼んだ");
  const run=vm.runInNewContext("judge",scene);
  const answer="判決です。おやつは半分ずつ！";
  const events=[];
  let respond;
  const waiting=new Promise(resolve=>respond=resolve);
  scene.fetch=async path=>({ok:true,json:()=>path==="/api/voice" ? waiting : {speech:answer,panel:[]}});
  scene.sfx.drumroll=()=>({stop(){}});
  scene.sfx.cymbal=scene.sfx.gavel=()=>{};
  scene.Speaker.prototype.playWav=async b=>audio.push(b);
  for(const fn of ["voteTime","react","flash","stamp","motion","reply"])scene[fn]=()=>events.push(fn);
  const hearing=run({name:"call_judge",args:{}});
  await new Promise(setImmediate);
  assert.match(get("log").textContent,/おやつは半分ずつ/);
  assert.deepEqual(audio,[]);
  respond({mimeType:"audio/wav",audio:"fictional"});
  await hearing;
  assert.deepEqual(audio,["fictional"]);
  assert.ok(events.includes("motion"));
});

// ふたりで対戦は3ラウンド。タヌ吉のせりふと子どもの発言を、届く順に流す
const talkTurn=(on,reply,heard)=>{on.said(reply);on.turnComplete();if(heard)on.heard(heard)};
test("duo is a three-round match that ends by itself after six turns",async()=>{
  const {scene,get,start,sockets}=fixture();
  const timers=[];
  scene.setTimeout=f=>{timers.push(f);return timers.length};
  await start();
  const on=sockets[0].on;await on.ready();
  const score=()=>get("soloScore").innerHTML;
  assert.match(score(),/ラウンド 1\/3/);
  const judge=vm.runInNewContext("judge",scene);
  talkTurn(on,"おうち裁判、開廷！ 原告さん、何があった？","アオです。昨日３回も呼んだよ");
  // 早すぎる判決は受け付けない
  on.said("３回も！？ 被告さん、どうだった？");
  // 遅れて届いた切れ端は被告の発言にしない
  on.heard("んだから");on.turnComplete();
  assert.equal(scene.window.duel().plays.length,1);
  let sent;scene.fetch=async(path,o)=>{if(path==="/api/verdict")sent=JSON.parse(o.body);return {ok:true,json:async()=>({speech:"判決！",panel:[]})}};
  on.heard("モモです。絶対聞こえてない");
  scene.Live.prototype.toolResponse=function(m){this.sent.push(m)};
  await judge({id:"x",name:"call_judge",args:{}});
  assert.equal(sent,undefined);
  assert.match(JSON.stringify(sockets[0].sent.at(-1)),/まだラウンド2/);
  assert.match(score(),/アオ 20/);assert.match(score(),/モモ/);
  assert.match(score(),/ラウンド 2\/3/);
  // 名前を呼ばれなくても順番で進む
  talkTurn(on,"ツッコミ合戦！","でも昨日は返事したよね、返事が聞こえたのに");
  talkTurn(on,"さあ返して！","パス");
  talkTurn(on,"最後は２倍！","今朝は時計を見た");
  assert.match(score(),/ラウンド 3\/3/);
  talkTurn(on,"さあ決め手は？","ない");
  on.said("決まったー！");on.turnComplete();
  assert.equal(scene.window.duel().done,true);
  assert.deepEqual(Array.from(scene.window.duel().plays,p=>p.side),[0,1,0,1,0,1]);
  assert.match(score(),/試合終了/);
  scene.sfx.drumroll=()=>({stop(){}});scene.sfx.cymbal=scene.sfx.gavel=()=>{};
  let panel,stamped;
  for(const fn of ["react","flash","motion","reply"])scene[fn]=()=>{};
  scene.voteTime=p=>{panel=p};scene.stamp=t=>{stamped=t};
  timers.findLast(f=>String(f).includes("duel?.done"))();
  await new Promise(setImmediate);
  assert.equal(sent.winner,"アオ");
  assert.deepEqual(Array.from(sent.names),["アオ","モモ"]);
  assert.equal(panel.length,3);
  assert.equal(stamped,"アオの勝ち");
});

test("a silent duo still reaches the verdict: hint first, then pass",async()=>{
  const {scene,start,sockets}=fixture();
  await start();await sockets[0].on.ready();
  const sent=sockets[0].sent, d=()=>scene.window.duel();
  const after=ms=>{scene.window.quiet(ms)};
  const base=sent.length;
  after(3000);assert.equal(sent.length,base);
  let t=0;
  for(let turn=0;turn<6;turn++){
    after(t+=6100);assert.equal(d().plays.length,turn);
    assert.match(JSON.stringify(sent.at(-1)),/ヒント/);
    after(t+=8100);assert.equal(d().plays.length,turn+1);
    if(turn<5)assert.match(JSON.stringify(sent.at(-1)),/パス/);
  }
  assert.equal(d().done,true);
  const end=sent.length;after(t+60000);assert.equal(sent.length,end);
});
test("silence help waits while someone is speaking, paused, or asked for time",async()=>{
  const {scene,get,start,sockets,states}=fixture();
  await start();await sockets[0].on.ready();
  const sent=sockets[0].sent;
  const cues=()=>sent.filter(m=>m?.clientContent).length, before=cues();
  sockets[0].on.heard("ちょっと待って");
  scene.window.quiet(12000);assert.equal(cues(),before);
  get("pauseBtn").onclick();
  const paused=cues();
  scene.window.quiet(90000);assert.equal(cues(),paused);
  assert.equal(scene.window.duel().plays.length,0);
});
test("a spoken turn with no clerk reply is counted and moved on",async()=>{
  const {scene,start,sockets}=fixture();
  await start();await sockets[0].on.ready();
  sockets[0].on.heard("アオです。昨日３回も呼んだよ");
  scene.window.quiet(5100);
  assert.equal(scene.window.duel().plays.length,1);
  assert.match(JSON.stringify(sockets[0].sent.at(-1)),/被告さん/);
});

test("silence help resumes after the evidence camera closes",async()=>{
  const {scene,start,sockets}=fixture();
  await start();await sockets[0].on.ready();
  vm.runInNewContext("camStream={getTracks:()=>[]}",scene);
  const n=sockets[0].sent.length;
  scene.window.quiet(0);scene.window.quiet(0);
  assert.equal(sockets[0].sent.length,n);
  vm.runInNewContext("hideCamera()",scene);
  scene.window.quiet(6100);
  assert.equal(sockets[0].sent.length,n+1);
});
