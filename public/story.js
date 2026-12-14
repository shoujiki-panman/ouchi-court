import {Floor,DIRECTIONS,watchCase} from "./court-eyes.js";
import {openBook,letters,tones} from "./partner.js";
import {caseArt} from "./story-art.js";

// Coordinates are percentages of the illustration. The hit areas are native buttons.
const scenes=[
  {
    title:"メッセージ", who:"konta",
    quote:"ほら、自分で食べたって書いてる。これで全文だよ！",
    task:"「続きがある」とわかるところをタッチ！",
    targets:[
      ["時刻",10,9,17,14,"３時４分に届いたんだね。何ページあるかもわかるかな？"],
      ["ページの数字",34,72,32,20],
      ["電池",71,9,18,14,"電池はまだあるよ。メッセージの下はどうなってる？"]
    ],
    hint:"「１／２」は、２ページのうちの１ページ目ってことだよ。",
    found:"２ページ目を発見！", proof:"食べたんじゃない。食べてみたいんだ！",
    reply:"うっ、願いごとだったのか。で、でも！　ぼくには写真がある！",
    next:"その写真、見せて！"
  },{
    title:"３時のおやつ", who:"konta",
    quote:"お皿は空っぽ。３時にはもう、部屋にプリンはなかったんだ！",
    task:"写真の中に、まだプリンがある。どこ？",
    targets:[
      ["スタックちゃん",7,31,34,48,"ぼくの顔が映ってるね。この部屋、ほかにも何かを映すものがあるよ。"],
      ["空のお皿",44,67,48,24,"このお皿は空っぽ。王冠がチラッと見えるところを探して！"],
      ["奥の鏡",55,7,38,49]
    ],
    hint:"写真の奥の鏡。黄色いものの上に、小さな王冠が見えない？",
    found:"鏡を拡大！", proof:"鏡の中に、丸ごと残ってる！",
    reply:"丸いロボがプリンを運んでる！？　どこへ行ったんだ！",
    next:"スタックちゃん、見てた？"
  },{
    title:"追え、王冠プリン！", who:"ponko",
    quote:"スタックちゃんが道を覚えてるよ。下のロボから、矢印の順に進んで！",
    task:"ロボが着いた場所をタッチ！",route:"↑　←　↑",
    targets:[
      ["ソファ",3,4,30,34],
      ["つくえ",35,4,30,34,"そこはまっすぐ進んだ場所。十字路を左に曲がってみて。"],
      ["台所",67,4,30,34,"台所へ行くには右だね。真ん中の矢印はどっち向き？"]
    ],
    hint:"下から上へ。十字路で左に曲がって、それから上。ピンクの家具の近くだよ。",
    found:"ソファの前で発見！", proof:"王冠プリン、無事に保護！",
    reply:"わしの発明「プリン配達１号」じゃ。お客より先にソファに届けてしもうた……。",
    next:"コン太、言うことは？"
  }
];
const endings=[
  ["はじめての味","そんな顔になるんだ。……ねえ、もうひとくち食べて。ぼくも、もういっかい味わいたい。","あまいって、こういう顔。"],
  ["ぷるぷる大事件","ぷるぷる、ぷるぷる……あっ、コン太まで！　裁判長、止めて！　机のプリンも落ちちゃう！","法廷じゅうが、ぷるぷる。"]
];
const cast={ponko:"ポン子",konta:"コン太",panic:"コン太",tanuki:"裁判長タヌキ",stack:"スタックちゃん"};
const deviceLabels={
  "wifi-ready":"Wi-Fi接続中・本体の頭にタッチ","wifi-on":"Wi-Fi連動中","wifi-wait":"本体の応答待ち",
  usb:"USB送信中・応答確認なし",fault:"USB通信エラー",screen:"画面のみ"
};
const next=label=>'<button class="caseNext">'+label+'</button>';
function markers(scene){
  return scene.targets.map(([name,x,y,w,h])=>
    `<button class="clue" style="--x:${x}%;--y:${y}%;--w:${w}%;--h:${h}%"><b>${name}</b></button>`).join("");
}
function track(count) {
  return '<ol class="caseTrack" aria-label="手がかり">'+scenes.map((s,i)=>
    `<li class="${i<count?"got":i===count?"current":""}">${i<count?"✓":i+1}　${["メッセージ","写真","行き先"][i]}</li>`).join("")+'</ol>';
}

// No microphone, camera permissions, remote AI or persistent profile in this episode.
export function startCase(root,hit,close,watch=watchCase,onScene=()=>{},book=openBook()) {
  let index=0, misses=0, phase="", ready=false, stopped=false, usedHint=false;
  let armingAt=Infinity, neutral=-1, neutralTrack=null, lifted=false, hintShown=false;
  let latest=null;
  const lowered=[false,false];
  const cues=new Floor();
  const dialog=root.closest("dialog");
  function draw(who,title,quote,action,buttons,caption="",ending=0) {
    neutral=-1;neutralTrack=null;lifted=hintShown=false;
    const scene=scenes[index];
    const found=phase==="reveal";
    const seek=phase==="choose";
    const count=phase==="intro"?0:index+(found?1:0);
    const showTrack=seek||found||phase==="submit";
    const tag=found && index<2?"そこ、ヘン！":found?"あった！":phase==="end"?"一件落着！":"";
    root.innerHTML=`<div class="caseScene" data-actor="${who}" data-step="${phase}" data-taste="${ending}">
      ${showTrack?track(count):""}
      <div class="caseBoard">
        ${caseArt(phase,index,ending)}
        ${seek?markers(scene):""}
        ${tag?`<strong class="caseStamp">${tag}</strong>`:""}
      </div>
      <div class="caseTalk">
        <div class="casePhase">${title}</div>
        <div class="speech">
          ${who==="stack"?"":`<div class="portrait"><img src="img/${who}.png" alt=""></div>`}
          <div><b>${cast[who]}</b><p>${quote}</p></div>
        </div>
        ${seek && scene.route?`<div class="route"><small>スタックちゃんの記憶</small><strong aria-label="上、左、上">${scene.route}</strong></div>`:""}
        <h3>${action}</h3>
      </div>
      <div class="caseDecision">
        <div class="caseChoices">${buttons}</div>
        <p class="caseTip" role="status">${caption}</p>
      </div>
      <div class="casePartner">
        <i class="botFace" aria-hidden="true"><i></i></i>
        <div><b>相棒 スタックちゃん</b><small class="caseLink">画面のみ</small>
        <span class="caseSignal"></span></div>
        ${seek?'<button class="caseHint">ヒント</button>':""}
      </div></div>`;
    onScene(phase,index,ending);
    dialog.scrollTop=0;
    root.querySelector("button").focus({preventScroll:true});
    if(seek)root.querySelector(".caseHint").onclick=hint;
    status(latest,"center");
  }
  function hint(){
    if(phase!=="choose")return;
    hintShown=usedHint=true;
    root.querySelector(".caseTip").textContent="スタックちゃん「"+scenes[index].hint+"」";
    hit("tick");
  }
  function status(data,look){
    const partner=root.querySelector(".casePartner");
    partner.dataset.look=look;
    partner.dataset.mood=["end","home","echo"].includes(phase)?"smile":phase==="reveal"?"wow":lifted?"smile":"rest";
    const update=(q,text)=>{const el=root.querySelector(q);if(el.textContent!==text)el.textContent=text};
    update(".caseLink",!data?"画面のみ":(deviceLabels[data.output]||"画面のみ")+
      " ・ "+(data.fresh.body?"挙手を検出可能":"腕の映像待ち")+" ・ "+(data.fresh.face&&data.mouths.some(m=>m!=="unknown")?"顔を検出":"顔待ち"));
    if(phase==="submit"){
      const progress=data?.fresh.body && data.hold ?
        Math.max(0,...data.hold.map((v,i)=>lowered[i]?v:0)):0;
      partner.style?.setProperty("--held",Math.min(100,progress)+"%");
    }
    const expression=data?.fresh.face && !cues.conflict && neutral>=0;
    update(".caseSignal",phase==="choose" && expression && !hintShown?"ぼくにニコッとすると、ヒントが出るよ！":
      phase==="submit"?(!ready?"ボタンで「そこ、ヘン！」を決めよう！":
        !lowered.some(Boolean)?"肩とひじを映して、手をおろしてね。":
        data.arms?.some((a,i)=>a && lowered[i])?"そのままキープ！":"よし、片手を上げよう！"):
      phase==="taste"?(expression?"いまだ！ ぼくにニコッとして！":data?.fresh.face?"ひとりで口を閉じてから、ニコッとしてね。":"ボタンでも味を教えてね。"):
      lifted?"ぼくもニコッ！":phase==="intro"?"きみは、ぼくの話を最後まで聞いてくれる？":
      phase==="end"?"明日も、ぼくがおやつ係だよ。":"");
  }
  function intro(){
    phase="intro";
    draw("konta","おやつ係、クビ！？","最後の王冠プリンを食べたのは、スタックちゃんだ！　証拠もあるよ。",
      "このままじゃ、相棒がおやつ係をクビになる！",
      next("スタックちゃんを助ける！"),"おかしなところを見つけて、コン太に「そこ、ヘン！」");
    root.querySelector("button").onclick=()=>{hit("tick");question()};
  }
  function question(){
    phase="choose";
    const scene=scenes[index];
    draw(scene.who,scene.title,scene.quote,scene.task,"");
    root.querySelectorAll(".clue").forEach((btn,i)=>btn.onclick=()=>{
      if(stopped || phase!=="choose" || btn.disabled)return;
      const [name,,,,,reason]=scene.targets[i];
      if(reason){
        misses++;
        hit("tick");
        btn.disabled=true;
        root.querySelector(".caseTip").textContent=reason;
        root.querySelector(".clue:enabled").focus({preventScroll:true});
        return;
      }
      if(!ready || index===2){reveal();return}
      hit("coin");
      phase="submit";
      armingAt=performance.now();
      lowered.fill(false);
      draw("ponko","いまだ！","「"+name+"」に気づいたのね。コン太に教えてあげて！",
        "片手をいったん下げて、顔の横で１秒！",next("そこ、ヘン！"),"ボタンだけでも進めるよ。");
      root.querySelector("button").onclick=reveal;
    });
  }
  function reveal(){
    if(stopped || (phase!=="submit" && phase!=="choose"))return;
    phase="reveal";
    if(index===2)hit("coin");
    else if(book.notes.length)hit("motif",book.notes);
    else hit("spot");
    const scene=scenes[index];
    draw(index===2?"tanuki":"panic",scene.found,scene.reply,scene.proof,next(scene.next));
    root.querySelector("button").onclick=()=>{hit();if(++index<scenes.length)question();else verdict()};
  }
  function verdict(){
    phase="verdict";
    hit("gavel");
    draw("konta","おやつ係、続投！","決めつけてごめん。ところで、スタックちゃん。このプリン、だれの分？",
      "スタックちゃん「ぼくを信じてくれた、きみの分だよ」",
      next("ふたりで、いただきます！"));
    root.querySelector("button").onclick=()=>{
      phase="taste";
      hit("tick");
      draw("stack","ひとくち、ちょうだい。","……って、言ってみたかったんだ。ぼく、食べられないから。どんな味か教えてよ。",
        "きみなら、どうやって伝える？",next("おいしい顔を見せる")+next("ぷるぷるをまねる"));
      root.querySelectorAll(".caseNext").forEach((btn,i)=>btn.onclick=()=>finish(i));
    };
  }
  function finish(ending){
    if(phase!=="taste"||stopped)return;
    phase="end";
    book.remember(ending);
    hit("fanfare");
    const [title,reply,line]=endings[ending];
    draw("stack",title,reply,line,next("相棒のおやつ帳をひらく")+next("もう一度遊ぶ")+next("タイトルに戻る"),
      misses||usedHint?"手がかりを３つ集めて、相棒を救った！":"一発で全問正解！　きみとぼく、最強のコンビだ。",ending);
    const [open,replay,back]=root.querySelectorAll(".caseNext");
    back.onclick=close;
    replay.onclick=replayCase;
    open.onclick=album;
  }
  function replayCase(){
    index=misses=0;
    usedHint=false;
    hit();
    intro();
  }
  function playSignal(notes,delay=0){
    hit("motif",notes,delay);
    // The same three beats are visible even with audio turned off.
    if(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return;
    const head=root.querySelector(".littlePartner");
    head?.animate?.(notes.flatMap((n,i)=>[
      {offset:i/3,transform:"none"},
      {offset:(i+.4)/3,transform:["translateY(9px)","rotate(8deg)","scale(1.07,.93)"][n]},
      {offset:(i+.97)/3,transform:"none"}
    ]),{duration:780,delay:delay*1000});
  }
  const phrase=notes=>notes.map(n=>tones[n]).join("　");
  function album(){
    phase="home";
    const song=book.notes;
    const line=book.both?"きみと作った味の辞書、２つ目まで埋まったよ！":
      book.last===0?"あの「あまい顔」、ぼくもできるよ。ほら、にこっ！":
      "おや？　きみの顔を見たら、またぷるぷるしてきた。";
    draw("stack","おかえり、相棒！",line,
      song.length?"ふたりの合図　"+phrase(song):"ぼくときみだけの合図、決めようよ。",
      next(song.length?"合図を変える":"合図を作る")+next("４通の手紙を読む")+next("第１話を遊ぶ"),
      book.temporary?"このタブを閉じるまで覚えているよ。":"このブラウザで、みんなで使うおやつ帳だよ。");
    if(song.length)playSignal(song);
    const [make,read,play]=root.querySelectorAll(".caseNext");
    make.onclick=()=>compose([]);
    read.onclick=()=>letter(0);
    play.onclick=replayCase;
  }
  function compose(notes){
    phase="compose";
    const slots=Array.from({length:3},(_,i)=>tones[notes[i]]||"○").join("　");
    draw("stack","ふたりの合図","ぼくはプリンの音が好き。……え、プリンって鳴らないの？",
      slots,next("木づち　トン")+next("スプーン　チン")+next("プリン　ぷるん")+next("やめる"),
      "好きな音をあと"+(3-notes.length)+"回。おなじ音でもいいよ。");
    const buttons=root.querySelectorAll(".caseNext");
    buttons.forEach((btn,i)=>btn.onclick=()=>{
      if(i===3){album();return}
      hit("motif",[i]);
      const song=notes.concat(i);
      if(song.length!==3){
        compose(song);
        root.querySelectorAll(".caseNext")[i].focus({preventScroll:true});
        return;
      }
      book.teach(song);
      phase="echo";
      draw("stack","覚えたよ！","おやつ帳を開いたら、この合図でお迎えするね。ふたりで対戦するときも「そこ、ヘン！」で鳴らせるよ。",
        phrase(song),next("もう一度聞く")+next("おやつ帳に戻る")+next("タイトルへ"),
        book.temporary?"このタブを閉じるまで覚えているよ。":"");
      playSignal(song,.38);
      const [listen,back,exit]=root.querySelectorAll(".caseNext");
      listen.onclick=()=>playSignal(song);
      back.onclick=album;
      exit.onclick=close;
    });
  }
  function letter(i){
    phase="letter";
    const pages=letters(book);
    const [who,title,quote]=pages[i];
    draw(who,title,quote,"おやつのあとに届いた手紙　"+(i+1)+" / "+pages.length,
      next(i+1<pages.length?"次の手紙":"はじめから読む")+next("おやつ帳に戻る"));
    hit("tick");
    const [turn,back]=root.querySelectorAll(".caseNext");
    turn.onclick=()=>letter((i+1)%pages.length);
    back.onclick=album;
  }
  if(book.last===null)intro();
  else album();
  const disconnect=watch((data,now=performance.now())=>{
    if(stopped || !dialog.open || globalThis.document?.hidden){
      latest=null;ready=false;cues.reset();neutral=-1;lifted=false;lowered.fill(false);
      return "center";
    }
    latest=data;
    const body=!!data?.fresh.body;
    if(!body)lowered.fill(false);
    const canSubmit=ready && body && phase==="submit" && now-armingAt>=850;
    // Discard early, stale and previously observed hand IDs. No replays on reconnect.
    data?.hands.forEach((seq,i)=>{
      if(body && phase==="submit" && data.arms?.[i]===false && !seq)lowered[i]=true;
      if(seq>0 && !(canSubmit && lowered[i]))cues.lastHand[i]=Math.max(cues.lastHand[i],seq);
    });
    const {events,look,lift}=cues.sample(data,now,false);
    ready=body && !cues.conflict;
    if(cues.conflict)lowered.fill(false);
    lifted=lift>=0;
    if(!data?.fresh.face || cues.conflict || data.mouths[neutral]==="unknown")neutral=-1;
    if(!cues.conflict && data?.fresh.face && !lifted && !data.lift?.some(Boolean)){
      const seats=[0,1].filter(i=>data.mouths[i]==="still");
      neutral=seats.length===1?seats[0]:-1;
      neutralTrack=data.tracks?.[neutral]??null;
    }
    if(neutral===lift && lifted && neutralTrack===(data.tracks?.[lift]??null)){
      if(phase==="choose" && !hintShown)hint();
      if(phase==="taste")finish(0);
    }
    if(canSubmit && ready && events.some(e=>e.type==="hand"))reveal();
    const direction=DIRECTIONS[look]||"center";
    status(data,direction);
    return direction;
  },()=>stopped || !dialog.open || globalThis.document?.hidden ? "rest" : root.querySelector(".casePartner").dataset.mood);
  return ()=>{stopped=true;disconnect?.()};
}
