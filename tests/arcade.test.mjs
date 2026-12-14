import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=file=>readFileSync(new URL("../public/"+file,import.meta.url),"utf8");
test("all title controls are present once, including live names and original game modes",()=>{
  const ids=[...source("index.html").matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  for(const name of ["nameEdit","courtName","courtOther","arcPanel","solo","open","quick","intro","topics","badgeShelf","rivalLine","theme","quickPlay","challengeBox"]){
    assert.equal(ids.filter(id=>id===name).length,1,name);
  }
});
test("quick match deck, correct answers, time limit, close and solo handoff",()=>{
  let clock=0, callback, buttons, next=0;
  const elem=()=>({classList:{add(){},contains(){return false}},style:{},value:"",focus(){},addEventListener(){},showModal(){},close(){this.onclose()},querySelector:()=>elem(),querySelectorAll:()=>buttons});
  const ids=new Map();
  const get=id=>{if(!ids.has(id))ids.set(id,elem());return ids.get(id)};
  Object.defineProperty(get('quickPlay'),'innerHTML',{set(html){
    buttons=[...html.matchAll(/class="answer">([^<]*)</g)].map(m=>({...elem(),textContent:m[1]}));
    this.claim=html.match(/<b>(.*?)<\/b>/)[1];
  }});
  get('solo').click=()=>next++;
  const env={performance:{now:()=>clock},window:{addEventListener(){},courtMuted:true},document:{body:elem(),getElementById:get,querySelector:elem},MutationObserver:class{observe(){}},setInterval(fn){callback=fn;return 1},clearInterval(){callback=null}};
  vm.runInNewContext(source("arcade.js").replace(/^import .*$/gm,"")+"\nglobalThis.questions=duels",env);
  get("quick").onclick();
  const seen=new Set();
  for(let i=0;i<6;i++){
    const claim=get("quickPlay").claim;
    assert.equal(buttons.length,3);
    seen.add(claim);
    const correct=env.questions.find(q=>q[0]===claim)[1];
    buttons.find(b=>b.textContent===correct).onclick();
    assert.equal(get("verbal").textContent,i?(i+1)+"連続論破！":"論破成功！");
    assert.equal(callback,null);
    get("nextDuel").onclick();
  }
  assert.equal(seen.size,6);
  clock=10001;callback();
  assert.equal(get("verbal").textContent,"時間切れ！");
  get("goSolo").onclick();
  assert.equal(next,1);
  assert.equal(callback,null);
});
