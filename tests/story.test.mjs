import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {startCase} from "../public/story.js";
import {takePairing,watchCase} from "../public/court-eyes.js";

function theatre(t){
  let buttons=[],elements={},poll,disconnects=0,html="";
  const dialog={open:true},audio=[];
  const root={
    closest:()=>dialog,
    set innerHTML(value){
      html=value;
      elements={};
      for (const q of ["caseTip","casePartner","caseLink","caseSignal"]){
        assert.ok(value.includes('class="'+q+'"'));
        elements["."+q]={textContent:"",dataset:{}};
      }
      buttons=[...value.matchAll(/<button class="(clue|caseNext|caseHint)">/g)]
        .map(([,name])=>({name,focus(){},disabled:false}));
    },
    querySelectorAll(q){return buttons.filter(b=>q==="button"||q==="."+b.name)},
    querySelector(q){
      if(q===".clue:enabled")return buttons.find(b=>b.name==="clue" && !b.disabled);
      return elements[q]||this.querySelectorAll(q)[0];
    }
  };
  const stop=startCase(root,k=>audio.push(k),()=>dialog.open=false,fn=>{poll=fn;return ()=>disconnects++});
  const page=()=>html.match(/data-step="(\w+)"/)[1];
  const press=(n=0)=>{
    const b=buttons[n];
    assert.ok(b && !b.disabled && typeof b.onclick==="function",page()+": "+n);
    b.onclick();
  };
  t.after(()=>{if(!disconnects)stop()});
  return {press,stop,poll,page,dialog,audio,root,html:()=>html,disconnects:()=>disconnects};
}
test("all three puzzles, both endings, replay and no-mic fallback",t=>{
  const f=theatre(t);
  for(const ending of [0,1]){
    assert.equal(f.page(),"intro");
    f.press();
    for(const answer of [1,2,0]){
      assert.equal(f.page(),"choose");
      assert.equal(f.root.querySelectorAll(".clue").length,3);
      if(!ending){
        f.press((answer+1)%3);
        assert.ok(f.root.querySelector(".caseTip").textContent.length>4);
        assert.equal(f.page(),"choose");
        f.press((answer+2)%3);
        assert.equal(f.root.querySelector(".clue:enabled"),f.root.querySelectorAll(".clue")[answer]);
      }
      f.press(answer);
      assert.equal(f.page(),"reveal");
      if(answer)assert.match(f.html(),/img\/panic.png/);
      f.press();
    }
    assert.equal(f.page(),"verdict");
    f.press(ending);
    assert.match(f.html(),ending?/おかわり開廷！/:/ひんやり和解！/);
    assert.equal(f.html().includes("一発で全問正解"),!!ending);
    f.press(1-ending);
  }
  assert.equal(f.dialog.open,false);
});
function frame(hands=[0,0],face=false,lift=false){
  return {output:"wifi-on",fresh:{face,body:true},hands,arms:[false,false],
    mouths:[face?"still":"unknown","unknown"],lift:[lift,false]};
}
test("only a new deliberate hand during presentation turns Stack-chan and confronts the fox",t=>{
  const f=theatre(t);
  const start=performance.now();
  f.press();
  assert.equal(f.poll(frame([0,1]),start),"center");
  f.press(1);
  assert.equal(f.page(),"submit");
  assert.equal(f.poll(frame([0,2]),start+180),"center");
  assert.equal(f.poll(frame([0,2]),start+1300),"center");
  assert.equal(f.page(),"submit");
  assert.equal(f.poll(frame(),start+1500),"center");
  assert.equal(f.poll(frame([0,3]),start+2600),"right");
  assert.equal(f.page(),"reveal");
  f.poll(frame([0,3]),start+2800);
  assert.equal(f.audio.filter(k=>k==="objection").length,1);
  f.press();f.press(2);
  assert.equal(f.page(),"submit");
  assert.equal(f.poll(null,start+4400),"center");
  assert.equal(f.poll(frame([0,4]),start+4600),"center");
  assert.equal(f.page(),"submit");
  f.press();
  assert.equal(f.page(),"reveal");
  f.stop();
  assert.equal(f.disconnects(),1);
  assert.equal(f.poll(frame([7,0]),start+8800),"center");
});
test("a change in mouth corners gives one hint without advancing or marking an answer",t=>{
  const f=theatre(t);
  f.press();
  const still=frame([0,0],true),smile=frame([0,0],true,true);
  f.poll(smile,100);
  assert.equal(f.root.querySelector(".caseTip").textContent,"");
  f.poll(still,210);
  const before=f.audio.length;
  assert.equal(f.poll(smile,320),"left");
  f.poll(smile,450);
  assert.equal(f.audio.length,before+1);
  assert.match(f.root.querySelector(".caseTip").textContent,/スタックちゃん/);
  assert.equal(f.page(),"choose");
  assert.ok(f.root.querySelectorAll(".clue").every(b=>!b.disabled));
  f.poll(null,580);
  assert.equal(f.root.querySelector(".casePartner").dataset.look,"center");
});
test("no camera on an unpaired page and no stale gesture after hiding",t=>{
  takePairing({hash:""},{});
  assert.equal(watchCase(()=>{}),null);
  const f=theatre(t);
  f.press();f.poll(frame());f.press(1);
  f.dialog.open=false;
  assert.equal(f.poll(frame([1,0]),performance.now()+2300),"center");
  assert.equal(f.page(),"submit");
});
test("story assets are wired into the title, cast, duel and local server",()=>{
  const src=name=>readFileSync(new URL("../public/"+name,import.meta.url),"utf8");
  for(const id of ["story","caseFile"])assert.equal(src("index.html").split('id="'+id+'"').length,2);
  for(const id of ["ponko","konta","tanuki","panic"]){
    assert.ok(src("index.html").includes("img/"+id+".png"));
    assert.ok(src("app.js").includes("img/"+id+".png"));
  }
  assert.match(src("arcade.js"),/img\/panic\.png/);
  assert.match(src("arcade.js"),/querySelector\("\.timeRail i"\)/);
  assert.match(src("arcade.css"),/top:var\(--headroom\);bottom:var\(--floor\)/);
});
test("a smile from a different camera track cannot reveal the previous player's hint",t=>{
  const f=theatre(t);
  f.press();
  f.poll({...frame([0,0],true),tracks:["A",null]},100);
  f.poll({...frame([0,0],true,true),tracks:["B",null]},220);
  assert.equal(f.root.querySelector(".caseTip").textContent,"");
  f.poll({...frame([0,0],true),tracks:["B",null]},340);
  f.poll({...frame([0,0],true,true),tracks:["B",null]},460);
  assert.match(f.root.querySelector(".caseTip").textContent,/スタックちゃん/);
});
test("paired story sends faces only if the active Wi-Fi bridge supports them",async t=>{
  const originalFetch=globalThis.fetch;
  const originalTimer=globalThis.setTimeout;
  t.after(()=>{
    globalThis.fetch=originalFetch;
    globalThis.setTimeout=originalTimer;
    takePairing({hash:""},{});
  });
  takePairing({hash:"#court-eyes="+"k".repeat(32)},{replaceState(){}});
  const requests=[];
  const snapshots=[
    {...frame(),expressions:true,output:"wifi-ready"},
    {...frame(),expressions:false},
    {...frame(),expressions:true},
    null
  ];
  let next;
  globalThis.setTimeout=(f,ms)=>{if(ms===75 || ms===700)next=f;return 1};
  globalThis.fetch=async(url,req)=>{
    assert.equal(url,"http://127.0.0.1:8765/eyes");
    requests.push(JSON.parse(req.body));
    return {ok:true,json:async()=>snapshots.shift()};
  };
  const stop=watchCase(()=>"right",()=>"wow");
  await new Promise(resolve=>setImmediate(resolve));
  for(let i=0;i<3;i++)await next();
  stop();
  assert.deepEqual(requests,[{look:"center"},{look:"right"},{look:"right"},{look:"right",face:"wow"}]);
});
