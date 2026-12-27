import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import * as voiceMode from "../public/voice-mode.js";
import * as duelMode from "../public/duel.js";
import * as paceMode from "../public/pace.js";
import * as robotMode from "../public/robot.js";
import {Floor, DIRECTIONS, takePairing} from "../public/court-eyes.js";

const signal = (left="still",right="still",hands=[0,0]) =>
  ({fresh:{face:true,body:true},mouths:[left,right],hands});
const left = signal("moving");
const reopen = signal("open");
function speaking() {
  const f = new Floor();
  f.heard(100);
  f.sample(left,100,false);
  assert.equal(f.sample(left,180,false).look,0);
  return f;
}
test("private fragment is stripped and malformed keys never enable polling",()=>{
  const values=[];
  const hist={replaceState:(_,__,url)=>values.push(url)};
  const read=hash=>takePairing({pathname:"/",search:"?debug",hash},hist);
  assert.equal(read(""),"");
  assert.equal(read("#court-eyes=bad"),"");
  assert.equal(read("#court-eyes="+"a".repeat(32)),"a".repeat(32));
  assert.deepEqual(values,["/?debug","/?debug"]);
});
test("look requires voice plus a single persistent moving mouth; stale cues clear gaze",()=>{
  const f=new Floor();
  f.sample(left,10,false);
  assert.equal(f.sample(left,100,false).look,-1);
  f.level(.2,180,false);
  f.level(.18,280,false);
  f.sample(signal("moving","moving"),290,false);
  const right=signal("still","moving");
  assert.equal(f.sample(right,360,false).look,-1);
  assert.equal(f.sample(right,450,false).look,1);
  assert.equal(f.sample(null,460,false).look,-1);
});
test("a raised hand is one objection, not a forced turn over a speaking child",()=>{
  const f=speaking(), hand=signal("still","still",[0,1]);
  assert.deepEqual(f.sample(hand,220,false).events,[{type:"hand",seat:1}]);
  assert.equal(f.objection(280),false);
  assert.deepEqual(f.sample(hand,350,false).events,[]);
  assert.deepEqual(f.sample(signal(),820,false).events,[{type:"invite",seat:1,both:false}]);
  assert.deepEqual(f.sample(hand,2500,false).events,[]);
});
test("simultaneous raised hands receive one cue and a fair order",()=>{
  const events=speaking().sample(signal("still","still",[2,1]),1000,false).events;
  assert.deepEqual(events,[{type:"hand",seat:1},{type:"invite",seat:1,both:true}]);
});
test("only a fresh reopening by the previous speaker can cut in",()=>{
  const f=speaking();
  assert.deepEqual(f.sample(reopen,950,false).events,[]);
  f.response(1500);
  assert.deepEqual(f.sample(signal("still","open"),1600,true).events,[]);
  assert.deepEqual(f.sample(signal("open","moving"),1700,true).events,[]);
  assert.deepEqual(f.sample(reopen,1800,true).events,[{type:"hold",seat:0}]);
  assert.ok(f.drop);
  assert.deepEqual(f.sample(reopen,1900,true).events,[]);
  f.heard(1920);
  f.endResponse();
  assert.equal(f.drop,false);
  assert.deepEqual(f.sample(signal(),4500,false).events,[]);
});
test("if turnComplete preceded playback end, stop local audio only; prompt once",()=>{
  const f=speaking();
  f.response(1100);
  f.endResponse();
  assert.equal(f.sample(reopen,1600,true).events[0].type,"hold");
  assert.equal(f.drop,false);
  assert.deepEqual(f.sample(signal(),4150,false).events,[{type:"prompt",seat:0}]);
  assert.deepEqual(f.sample(signal(),8000,false).events,[]);
});
test("camera loss cannot leave a mute latch, and a paused hand cannot replay",()=>{
  const f=speaking();
  f.response(1200); f.sample(reopen,1520,true);
  f.sample(null,4200,false);
  assert.equal(f.drop,false);
  const hand=signal("still","still",[1,0]);
  f.sample(hand,5200,false); f.reset();
  assert.deepEqual(f.sample(hand,6000,false).events,[]);
});
test("real game callbacks stop queued audio, discard late handoff, keep the first seat and disconnect",async()=>{
  let clock=0, capture, liveOn, stopped=0, closed=0, plays=0;
  const sent=[], dom=new Map();
  const el=()=>({style:{setProperty(){}},dataset:{},classList:{contains(){return false},add(){},remove(){},toggle(){}},
    append(){},remove(){},removeAttribute(){},querySelector:()=>({})});
  const get=id=>{if(!dom.has(id))dom.set(id,el());return dom.get(id)};
  const scope={
    ...voiceMode,...duelMode,...paceMode,...robotMode,pointsShow:robotMode.points,GptLive:class{},Floor,DIRECTIONS,takePairing,URLSearchParams,URL,innerWidth:800,history:{replaceState(){}},
    location:{search:"",hash:"#court-eyes="+"a".repeat(32)},performance:{now:()=>clock},
    window:{},document:{getElementById:get,createElement:el,querySelectorAll:()=>[],querySelector:()=>null,body:el()},
    setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},requestAnimationFrame(){},
    localStorage:{getItem:()=>"",setItem(){}},crypto:{randomUUID:()=>"fake"},
    fetch:async()=>({ok:true,json:async()=>({})}),
    connectEyes:(_,receive)=>{capture=receive;return ()=>closed++},
    Live:class{close(){} constructor({on}){liveOn=on} send(m){sent.push(m)} toolResponse(m){sent.push(m)}},
    Speaker:class{clip(){}play(){plays++;this.busy=true}stop(){this.busy=false;stopped++}},
    startMic:async()=>()=>{},addressedParty:()=>-1,selfNamedParty:()=>-1,
    sfx:{bgm:()=>({faster(){},level(){},loud(){}}),fanfare(){},objection(){},partnerCall(){}},
  };
  const js=readFileSync(new URL("../public/app.js",import.meta.url),"utf8").replace(/^import .*$/gm,"");
  vm.runInNewContext(js+"\nglobalThis.run=openCourt;globalThis.seat=childSeat;globalThis.close=shutLive;",scope);
  await scope.run();
  await liveOn.ready();
  liveOn.heard("えと");
  capture(left); clock=100;
  assert.equal(capture(left),"left");
  clock=1500;
  liveOn.audio("first");
  liveOn.said("では");
  clock=1600;
  capture(reopen);
  assert.equal(stopped,1);
  assert.equal(get("shout").textContent,"続き、どうぞ！");
  liveOn.said("被告さん、どうぞ");
  liveOn.audio("late");
  assert.equal(plays,1);
  assert.equal(scope.seat(),"plaintiff");
  liveOn.toolCall([{name:"call_judge",id:"premature"}]);
  assert.match(sent.at(-1)[0].response.result,/保留/);
  liveOn.interrupted();
  liveOn.heard("まだ");
  liveOn.turnComplete();
  clock=4200;
  capture(signal("still","still",[1,0]));
  assert.equal(get("shout").textContent,"そこ、ヘン！");
  // 手を挙げても、順番は3ラウンドの進行のまま
  const before=sent.length;
  liveOn.turnComplete(); clock+=700;
  capture(signal());
  assert.equal(sent.length,before);
  scope.close();
  assert.equal(closed,1);
});
test("solo round ignores gestures and respects explicit name corrections",async()=>{
  let clock=0, capture, liveOn, stopped=0, closed=0, plays=0;
  const sent=[], dom=new Map();
  const el=()=>({style:{setProperty(){}},dataset:{},classList:{contains(){return false},add(){},remove(){},toggle(){}},
    append(){},remove(){},removeAttribute(){},querySelector:()=>({})});
  const get=id=>{if(!dom.has(id))dom.set(id,el());return dom.get(id)};
  const scope={
    ...voiceMode,...duelMode,...paceMode,...robotMode,pointsShow:robotMode.points,GptLive:class{},Floor,DIRECTIONS,takePairing,URLSearchParams,URL,innerWidth:800,history:{replaceState(){}},
    location:{search:"",hash:"#court-eyes="+"a".repeat(32)},performance:{now:()=>clock},
    window:{},document:{getElementById:get,createElement:el,querySelectorAll:()=>[],querySelector:()=>null,body:el()},
    setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},requestAnimationFrame(){},
    localStorage:{getItem:()=>"",setItem(){}},crypto:{randomUUID:()=>"fake"},
    fetch:async()=>({ok:true,json:async()=>({topics:[{motion:"テスト",detail:"説明"}],level:1,bullets:[]})}),
    connectEyes:(_,receive)=>{capture=receive;return ()=>closed++},
    Live:class{close(){} constructor({on}){liveOn=on} send(m){sent.push(m)} toolResponse(m){sent.push(m)}},
    Speaker:class{clip(){}play(){plays++;this.busy=true}stop(){this.busy=false;stopped++}},
    startMic:async()=>()=>{},addressedParty:()=>-1,selfNamedParty:()=>-1,
    sfx:{bgm:()=>({faster(){},level(){},loud(){}}),fanfare(){},objection(){},partnerCall(){}},
  };
  const js=readFileSync(new URL("../public/app.js",import.meta.url),"utf8").replace(/^import .*$/gm,"");
  vm.runInNewContext(js+"\nglobalThis.run=openCourt;globalThis.seat=childSeat;globalThis.close=shutLive;",scope);

  const button=el();button.dataset.s="賛成";
  get("topics").querySelectorAll=()=>[button];
  get("topicList").querySelectorAll=()=>[];
  get("topicList").querySelector=()=>el();
  get("courtName").value="シュウ";
  await get("solo").onclick();
  await button.onclick();
  await new Promise(r=>setImmediate(r));
  await liveOn.ready();
  liveOn.said("ラウンド1！どう思う？");
  assert.match(get('steps').innerHTML,/class="now">ラウンド1/);
  assert.match(get('steps').innerHTML,/ラウンド3/);
  capture(signal("unknown","unknown",[1,0]));
  assert.notEqual(get("shout").textContent,"そこ、ヘン！");
  assert.match(get("rdkinfo").textContent,/映像受信/);
  scope.window.prompt=()=>"しゅうた";
  get("changeName").onclick();
  assert.match(JSON.stringify(sent.at(-1)),/しゅうた/);
  liveOn.said("シュウさんですね？");
  assert.equal(vm.runInNewContext("parties[0]",scope),"しゅうた");
});test("voice attribution needs a consistent track, and ambiguous faces release it",()=>{
  const f=new Floor(),r={...signal("still","moving"),tracks:["1","2"],faces:2};
  f.heard(100);
  f.sample(r,100,false);
  f.sample(r,210,false);
  assert.equal(f.participant(210),1);
  assert.equal(f.participant(1000),-1);
  assert.equal(f.sample({...r,tracks:["2","1"]},310,false).look,-1);
  assert.equal(f.participant(310),-1);
  f.reset();
  f.heard(500);
  f.sample(left,500,false); f.sample(left,600,false);
  assert.equal(f.participant(600),-1);
});
test("silent expression draws gaze without a speaker or interruption",()=>{
  const f=new Floor(),r={...signal(),lift:[true,false]};
  assert.deepEqual(f.sample(r,500,false),{events:[],look:0,lift:0});
  assert.equal(f.participant(500),-1);
  assert.equal(f.sample(r,600,true).look,-1);
  assert.equal(f.sample(null,900,false).look,-1);
});
test("a deliberate hand directs gaze briefly with no face stream",()=>{
  const f=new Floor();
  const hand={...signal("unknown","unknown",[0,1]),fresh:{body:true,face:false}};
  assert.equal(f.sample(hand,10,false).look,1);
  assert.equal(f.participant(10),-1);
  assert.equal(f.sample(hand,1600,false).look,-1);
});

test("the catchphrase works across transcripts, once, only during live debate",()=>{
  const js=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");
  const scope={mode:"versus",duel:null,npcTalking:false,
    judging:false,paused:false,judged:false,userClosed:false};
  const api=vm.runInNewContext(js.slice(js.indexOf("function hasCall("),js.indexOf("function showCall("))+";({hasCall,canCall})",scope);
  assert.equal(api.canCall(),false);
  scope.duel={done:false};
  assert.ok(api.canCall());
  const chunks=["そ","こ、","ヘ","ン！","コン太、","そこ変だよ"];
  let heard="",count=0;
  for(const t of chunks){
    if(!api.hasCall(heard)&&api.hasCall(heard+t))count++;
    heard+=t;
  }
  assert.equal(count,1);
  for(const word of ["そこ、へん！","そこ変","異議あり！"])assert.ok(api.hasCall(word));
  for(const word of ["そこ変える？","そこ変更した","あそこ変数"])assert.equal(api.hasCall(word),false);
  for(const k of ["paused","judged","judging","userClosed","npcTalking"]){
    scope[k]=true; assert.equal(api.canCall(),false);scope[k]=false;
  }
  scope.duel.done=true;assert.equal(api.canCall(),false);scope.duel.done=false;
  scope.mode="solo";assert.equal(api.canCall(),false);
});
