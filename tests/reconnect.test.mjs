import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {PUNISHMENTS} from "../public/punishments.js";
import {addressedParty,selfNamedParty} from "../public/names.js";

function fixture({failToken=false,delay=false}={}) {
  const ids=new Map(), sockets=[],audio=[],signals=[],listeners={},states=[];
  let permit;
  const el=()=>({style:{setProperty(){}},dataset:{},value:"",textContent:"",
    append(){},querySelector:()=>el(),setAttribute(){},removeAttribute(){},focus(){},
    classList:{contains(){return false},toggle(){},add(){},remove(){}}});
  const get=id=>{if(!ids.has(id))ids.set(id,el());return ids.get(id)};
  const scene={
    window:{},document:{body:el(),createElement:el,getElementById:get,querySelectorAll:()=>[],querySelector:()=>null,
      addEventListener(k,f){listeners[k]=f}},URL,URLSearchParams,location:{search:"",hash:""},innerWidth:900,crypto:{randomUUID:()=>"id"},
    setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},requestAnimationFrame(){},
    localStorage:{getItem(){throw Error("blocked")},setItem(){throw Error("blocked")}},
    PUNISHMENTS, addressedParty, selfNamedParty,
    fetch:async path=>{if(failToken&&path==="/api/token")throw Error("offline");return {ok:true,json:async()=>({})}},
    activate(){},Speaker:class{ctx={state:"running"};play(b){audio.push(b)}stop(){}level(){return 0}},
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
  vm.runInNewContext(source+"\nObject.assign(window,{openCourt,note,paused:()=>paused});",scene);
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
