import {household as book} from "./partner.js";
import {startCase} from "./story.js";
import {sfx} from "./sfx.js";

const el=id=>document.getElementById(id);
const modal=el("arcPanel");
const episode="第１話　相棒はプリン泥棒！？";
function updateStoryLabel(){
  el("storySub").textContent=book.last===null?episode:"第１話・相棒のおやつ帳";
}
updateStoryLabel();
let audio, music, quoteTimer, timer, stopCase, serial=0;
function sound(){
  if(window.courtMuted)return;
  try{
    audio??=new AudioContext();
    audio.resume().catch(()=>{});
    if(!music){
      music=sfx.bgm(audio,msg=>{
        el("themeText").textContent=msg==="BGM 終了"?"BGM":msg.includes("読込")?"BGM …":"BGM ON";
        el("theme").setAttribute("aria-pressed",String(msg!=="BGM 終了"));
      });
      music.loud(true);
    }
    return audio;
  }catch{}
}
function silence(){
  music?.stop();
  music=null;
}
function hit(kind="tick",...args){
  const ctx=sound();
  if(ctx)sfx[kind](ctx,...args);
}
el("theme").onclick=()=>{
  if(music){
    window.courtMuted=true;
    silence();
    el("themeText").textContent="BGM OFF";
  }else{
    window.courtMuted=false;
    sound();
  }
};
el("solo").addEventListener("click",()=>hit("gavel"));
el("topics").addEventListener("click",e=>{
  if(e.target.closest(".side"))silence();
  else hit();
},true);
el("open").addEventListener("click",silence,true);
window.addEventListener("pagehide",silence);
new MutationObserver(()=>{
  if(document.body.classList.contains("inCourt"))silence();
}).observe(document.body,{attributes:true,attributeFilter:["class"]});

function panel(section,title){
  for(const id of ["nameForm","prizes","quickPlay","caseFile"])el(id).hidden=section!==id;
  el("arcHeading").textContent=title;
  modal.showModal();
}
el("collection").onclick=()=>{hit();panel("prizes","獲得バッジ")};
el("nameEdit").onclick=()=>{hit();panel("nameForm","なんて呼ぶ？");el("courtName").focus()};
let actorLine;
function scoreScene(phase,index){
  actorLine?.pause();
  actorLine=null;
  if(window.courtMuted)return;
  const tension=phase==="submit" || (index===2 && (phase==="choose" || phase==="reveal"))?1:
    (phase==="choose" || phase==="reveal") ? .5 : 0;
  music?.level(tension);
  const key=phase==="reveal"?["kon-iisugi","kon-gunu"][index]:null;
  if(key){
    actorLine=new Audio("voice/"+key+".mp3");
    actorLine.play().catch(()=>{});
  }
}
function endCase(){
  if(stopCase)scoreScene("end",0);
  stopCase?.();
  stopCase=null;
}
window.addEventListener("pagehide",endCase);
modal.onclose=()=>{
  endCase();
  serial++;
  clearInterval(timer);
  el("playerLabel").textContent=el("courtName").value.trim()||"なまえ";
};
modal.onclick=e=>{if(e.target===modal){
  const b=modal.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close();
}};
el("arcClose").onclick=()=>modal.close();
for(const [who,lines] of Object.entries({
  pon:["「そこ、ヘン！」のあとは、どこがヘンか教えてね。","たとえば？ それが言えたら強いよ！","最後のラウンドは得点２倍！"],
  kon:["ぼくに勝てるかな？","「みんな」って、誰のこと？","その理由、さっきも聞いたよ？"],
  chief:["静粛に！","言い分は、両方聞くぞ！","さあ、どっちの言い分が強い？"]
})){
  let i=0;
  document.querySelector("#intro ."+who).onclick=()=>{
    hit(who==="chief"?"gavel":"tick");
    const q=el("quote");
    clearTimeout(quoteTimer);
    q.textContent="";
    void q.offsetWidth;
    const memory={pon:"ごめんは、２枚目に書いたの。",kon:"今度は最後まで聞くよ。",chief:"配達１号？　今は修理中じゃ。"};
    const dialogue=book.last===null?lines:[memory[who],...lines];
    q.textContent=dialogue[i++%dialogue.length];
    quoteTimer=setTimeout(()=>q.textContent="",2250);
  };
}

const duels=[
  ["クラスの３人が賛成した。だから、全員が賛成だ！","残りの人にも聞いたの？","ぼくの友達は４人だよ！","賛成って言いやすいよね。","３人の意見だけで、全員の気持ちは決められないよ。","うっ…ほかの子には聞いてない。"],
  ["雨の日にテストで満点だった。雨のおかげだ！","勉強したおかげかもよ？","じゃあ毎日雨にしよう！","ぼくは晴れのほうが好き！","同じ日に起きたことが、原因とは限らないんだ。","昨日の猛勉強、見てたのか！？"],
  ["昨日ぼくが洗ったから、今日からずっと君がお皿洗いね。","１回で、どうしてずっとなの？","お皿って丸いよね。","昨日はカレーだったよね。","昨日の１回と、これからの全部。回数の差に気づけたね。","一生分、押しつける作戦が…！"],
  ["犬が苦手なら、絶対に猫が好きなはずだ！","両方とも苦手な人もいるよ。","猫のほうが小さいよ。","犬は散歩が好きだよ。","選択肢は２つだけじゃない。ほかの可能性を示すと強いよ。","まさかの、どっちも苦手！？"],
  ["昨日なくなったプリン、甘い物が好きな君が食べたんだ！","好きってだけで、証拠はあるの？","チョコも好きだよ！","きっとおいしかったよ。","好きなことと、実際に食べたことは別だよ。","スプーンの指紋、調べてないぞ…"],
  ["朝寝坊を１回した。君はいつも遅刻してるんだね！","１回だけで「いつも」になる？","朝は眠いもん。","目覚まし時計を買うよ。","「１回」が「いつも」に変わったところが弱点だよ。","くっ、「いつも」は盛りすぎた！"]
];
let deck=[], streak=0;
function play(){
  clearInterval(timer);
  const id=++serial;
  if(!deck.length)deck=duels.map((_,i)=>i);
  const [claim,right,b,c,why,retort]=duels[deck.splice(Math.floor(Math.random()*deck.length),1)[0]];
  const choices=[b,c];
  choices.splice(Math.floor(Math.random()*3),0,right);
  const board=el("quickPlay");
  board.className="";
  board.innerHTML=`<div class="accuse"><div class="foxCut"><img src="img/konta.png" alt="コン太"><span class="display">弁護人 コン太</span></div><b>${claim}</b><em id="retort" hidden></em></div>
    <div class="duelDesk">
    <div class="paperPop" aria-hidden="true">${Array.from({length:24},(_,i)=>`<i style="--a:${i*15}deg;--d:${15+(i*7)%19}vmin;--c:${["#ff397a","#fff","#42fcde","#ffe435","#9063ff"][i%5]}"></i>`).join("")}</div>
    <div class="duelHud"><span class="display">連勝 × ${streak}</span><strong id="countSec">10 秒</strong></div>
    <div class="timeRail"><i></i></div>
    <p id="verbal" aria-live="polite">いちばん強い反論を選べ！</p>
    ${choices.map(x=>`<button class="answer">${x}</button>`).join("")}
    <div id="verbalResult" hidden><p>${why}</p><button class="arcAction display" id="nextDuel">次の勝負！</button> <button class="arcAction display" id="goSolo">３ラウンド本番へ</button></div></div>`;
  const buttons=[...board.querySelectorAll(".answer")];
  let over=false, seconds=10;
  const bar=board.querySelector(".timeRail i"),end=performance.now()+10000;
  function finish(choice){
    if(id!==serial||over)return;
    clearInterval(timer);
    over=true;
    const win=choice===right;
    if(win)board.querySelector(".foxCut img").src="img/panic.png";
    streak=win?streak+1:0;
    board.className=win?(streak>=3?"won fever":"won"):"miss";
    el("retort").hidden=false;
    el("retort").textContent=win?retort:choice?"ふふん、そこじゃないよ！":"時間だよ。ぼくの勝ち！";
    el("countSec").textContent=win?((10000-Math.max(0,end-performance.now()))/1000).toFixed(2)+" 秒で反論":"正解はこちら";
    board.querySelector(".duelHud span").textContent="連勝 × "+streak;
    if(win && streak>1)hit("coin");
    hit(win?"objection":"gavel");
    el("verbal").textContent=win?(streak>1?streak+"連続論破！":"論破成功！"):choice?"惜しい！":"時間切れ！";
    el("verbal").className=win?"win display":"display";
    buttons.forEach(btn=>{
      btn.disabled=true;
      if(btn.textContent===right)btn.classList.add("correct");
      else btn.hidden=true;
    });
    el("verbalResult").hidden=false;
    el("nextDuel").focus();
  }
  buttons.forEach(btn=>btn.onclick=()=>finish(performance.now()<end?btn.textContent:null));
  el("nextDuel").onclick=()=>{hit();play()};
  el("goSolo").onclick=()=>{modal.close();el("solo").click()};
  timer=setInterval(()=>{
    const left=Math.max(0,end-performance.now());
    const now=Math.ceil(left/1000);
    if(now!==seconds){
      seconds=now;
      el("countSec").textContent=now+" 秒";
      if(now<=3 && now){board.className="rush";hit("tick")}
    }
    bar.style.transform="scaleX("+left/10000+")";
    if(!left)finish(null);
  },50);
}
el("quick").onclick=()=>{hit();panel("quickPlay","10秒！ 論破チャレンジ");play()};
el("story").onclick=()=>{
  endCase();
  if(book.last===null)hit("gavel");
  else if(!book.notes.length)hit();
  panel("caseFile",episode);
  stopCase=startCase(el("caseFile"),hit,()=>modal.close(),undefined,(phase,index)=>{
    el("arcHeading").textContent=["home","compose","echo","letter"].includes(phase)?"相棒のおやつ帳":episode;
    if(phase==="end")updateStoryLabel();
    scoreScene(phase,index);
  },book);
};
