import {Floor,DIRECTIONS,watchCase} from "./court-eyes.js";

// A stand-alone mystery. All testimony and clues are local, with no microphone session.
const cast = {ponko:"弁護人 ポン子",konta:"弁護人 コン太",tanuki:"裁判長 タヌキ",panic:"弁護人 コン太"};
const cases = [
  {
    who:"konta",quote:"３時ぴったり、ポン子が王冠プリンを丸ごと食べた！　スプーンをなめてたのが証拠だ！",
    ask:"コン太の話をくつがえすのは？",
    clues:[
      ["spoon","銀のスプーン","カラメルがついている","味見しただけかも。丸ごと食べたかどうか、確かめよう。"],
      ["pudding","３時２分の写真","王冠プリンは、まだ丸ごと！"],
      ["paper","買い物メモ","卵、牛乳、おさとう","たしかに材料はそろってる。でも、食べた時刻はわからないね。"]
    ],
    reveal:"丸ごと残ってる！", reply:"なっ……！　ちょ、ちょっと待った。その写真、昨日のじゃないのか？"
  },{
    who:"ponko",quote:"写真のすみを拡大して！　ガラスに映ったコン太の首に、わたしが縫った赤いネクタイが……。",
    ask:"この写真が「昨日」じゃない証拠は？",
    clues:[
      ["clock","壁の時計","３時２分を指している","時刻はわかる。でも、昨日も３時２分はあったよね。"],
      ["paper","昨日の献立","おやつはカッププリン","昨日もプリンだったの？　ますます写真の日付が大事だね。"],
      ["tie","たった１本のネクタイ","今日のお昼、ポン子が作ってコン太に贈った"]
    ],
    reveal:"昨日はまだなかった！",reply:"うっ……うれしくて、すぐにつけたんだ。ポン子、ごめん！　あれ？　裁判長の木槌に紙が……。"
  },{
    who:"tanuki",quote:"「３時３分。王冠プリンを、マイナス１８度の部屋に避難させた」……こ、この字、わしの字じゃな。",
    ask:"プリンを探しに行こう！",
    clues:[
      ["ice","冷凍庫","−18℃。アイスのおとなり"],
      ["milk","冷蔵庫","４℃。牛乳のおとなり","冷たいけど、メモの温度には届かないよ。もっと寒い場所は？"],
      ["pot","炊飯器","65℃。保温中","あったかいごはんの上にプリン……想像しちゃった。メモは氷点下だよ！"]
    ],
    reveal:"冷凍庫で発見！",reply:"ひと晩でアイスになるか、実験中じゃった！　ポン子、すまん。このプリンの判決はきみに任せよう！"
  }
];
const art = {
  pudding:'<ellipse cx="48" cy="76" rx="43" ry="12" fill="white"/><path d="M24 32h48l10 36c2 18-70 18-68 0Z" fill="#ffcd32"/><path d="M22 43c0-25 52-25 52 0q-8 14-13 2-7 21-14 2-15 8-25-4" fill="#ba4b23"/><path d="M35 34l-5-20 12 8 6-15 8 15 12-8-5 20z" fill="#ffe959"/>',
  tie:'<path d="M29 10h38l-9 22 9 40-19 16-19-16 9-40z" fill="#ff2566"/><path d="M38 32h20M33 53l26-13m-29 28 32-15" fill="none"/>',
  spoon:'<path d="M57 43Q65 51 80 33C99 5 71 1 54 20Q43 31 48 36L10 74q-5 12 9 10Z" fill="#c7d5ef"/><path d="M67 29l6-6" stroke="#a54318"/>',
  paper:'<path fill="#fff9d6" d="M15 10h66v76H15z"/><path d="M30 28h34M30 45h28M30 62h24"/>',
  clock:'<circle cx="48" cy="48" r="40" fill="white"/><path d="M54 16l-6 32 25 1" fill="none" stroke="#e82458"/>',
  ice:'<path fill="#7fdfff" d="M10 29l36-18 39 15v46L47 87 10 71Z"/><path d="M10 29l37 15 38-18M47 44v43M24 46v14" fill="none"/>',
  milk:'<path fill="white" d="M32 10h32v15l10 13v47H22V38l10-13Z"/><path fill="#79caff" d="M22 38h52v32H22z"/>',
  pot:'<path fill="#ff7a78" d="M11 43h74v24q0 17-16 17H27q-16 0-16-17z"/><path d="M10 43q38-24 76 0M42 31h12M36 18V9m24 9V9" fill="white"/>'
};
const icon = key=>'<svg aria-hidden="true" viewBox="0 0 96 96" stroke="#24112f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">'+art[key]+'</svg>';
const endings=[
  ["ひんやり和解！","プリンを４つに切ると、コン太がいちばん大きなひと切れをポン子に差し出した。「４人目？　もちろん、きみだよ！」"],
  ["おかわり開廷！","「罰として、わしがおかわりを作ろう！」翌日、冷凍庫から出てきたのは……王冠プリン、なんと４８個。"]
];
const hints=[
  "ぼくが写真を撮ったのは、コン太が見たっていう時刻よりあとだよ。",
  "昨日はなかったものが写っていれば、写真の日付がわかるよ。",
  "マイナスは、０度よりも寒いってこと。氷はどこで作る？"
];
const deviceLabels={
  "wifi-ready":"Wi-Fi接続中・本体の頭にタッチ","wifi-on":"Wi-Fi連動中","wifi-wait":"本体の応答待ち",
  usb:"USB送信中・応答確認なし",fault:"USB通信エラー",screen:"画面のみ"
};

// Take evidence first. Only a new gesture *after* arming can submit it.
// Keep the game playable without pairing, on stream loss or in a hidden tab.
export function startCase(root,hit,close,watch=watchCase,onScene=()=>{}) {
  let index=0, misses=0, phase="", ready=false, stopped=false;
  let armingAt=Infinity, neutral=-1, neutralTrack=null, lifted=false, hintShown=false;
  let latest=null;
  const lowered=[false,false];
  const cues=new Floor();
  const dialog=root.closest("dialog");
  function draw(who,title,quote,action,buttons,caption="") {
    neutral=-1;neutralTrack=null;lifted=hintShown=false;
    root.innerHTML=`<div class="caseScene" data-actor="${who}" data-step="${phase}">
      <div class="caseArt"><img src="img/${who}.png" alt=""><strong>${cast[who]}</strong></div>
      <div class="testimony">
        <div class="casePhase">${title}</div>
        <p class="speech">${quote}</p>
        ${action?"<h3>"+action+"</h3>":""}<div class="caseChoices">${buttons}</div>
        <p class="caseTip" role="status">${caption}</p>
        <div class="casePartner">
          <i class="botFace" aria-hidden="true"><i></i></i>
          <div><b>助手 スタックちゃん</b><small class="caseLink">画面のみ</small>
          <span class="caseSignal"></span></div>
          ${phase==="choose"?'<button class="caseHint">ヒント</button>':""}
        </div>
      </div></div>`;
    onScene(phase,index);
    dialog.scrollTop=0;
    root.querySelector("button").focus({preventScroll:true});
    if(phase==="choose")root.querySelector(".caseHint").onclick=hint;
    status(latest,"center");
  }
  const button=label=>'<button class="caseNext">'+label+'</button>';
  function hint(){
    if(phase!=="choose")return;
    hintShown=usedHint=true;
    root.querySelector(".caseTip").textContent="スタックちゃん「"+hints[index]+"」";
    hit("tick");
  }
  function status(data,look){
    const partner=root.querySelector(".casePartner");
    partner.dataset.look=look;
    partner.dataset.mood=phase==="reveal"?"wow":lifted?"smile":"rest";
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
      phase==="submit"?(!ready?"このままボタンで突きつけよう！":
        !lowered.some(Boolean)?"肩とひじを映して、手をおろしてね。":
        data.arms?.some((a,i)=>a && lowered[i])?"そのままキープ！":"よし、片手を上げよう！"):
      lifted?"ぼくもニコッ！":phase==="intro"?"ぼくの写真、証拠になるかな？":"");
  }
  function intro(){
    phase="intro";
    draw("ponko","午後３時５分　おやつの時間","ちょっと！　わたし、弁護人なのに……今日は、うったえられる側！？",
      "消えたのは、世界にひとつの王冠プリン。",
      button("ポン子の弁護を引き受ける"),"３つのナゾを、証拠で解こう。声は出さなくて大丈夫。");
    root.querySelector("button").onclick=()=>{hit("gavel");question()};
  }
  function question(){
    phase="choose";
    const round=cases[index];
    draw(round.who,"証拠を選ぶ　"+(index+1)+" / 3",round.quote,round.ask,
      round.clues.map(([key,name,desc])=>`<button class="clue">${icon(key)}<span><b>${name}</b><small>${desc}</small></span></button>`).join(""));
    root.querySelectorAll(".clue").forEach((btn,i)=>btn.onclick=()=>{
      const reason=round.clues[i][3];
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
      const [,name,desc]=round.clues[i];
      draw("ponko","いまだ！　異議あり！","「"+name+"」を突きつけよう！",
        "腕を一度下げて、顔の横で１秒挙げよう。",button("ボタンで突きつける"),desc);
      armingAt=performance.now();
      lowered.fill(false);
      root.querySelector("button").onclick=reveal;
    });
  }
  function reveal(){
    if(phase!=="submit" && phase!=="choose")return;
    phase="reveal";
    hit(index===2?"gavel":"objection");
    const round=cases[index];
    draw(index===2?"tanuki":"panic",round.reveal,round.reply,"",button(index===2?"判決を出す":"次の証拠へ"));
    root.querySelector("button").onclick=()=>{hit();if(++index<cases.length)question();else verdict()};
  }
  function verdict(){
    phase="verdict";
    draw("ponko","最終判決","無実を証明してくれて、ありがとう。で、この冷え冷えのプリン、どうする？","きみの判決を選ぼう。",
      button("４人で分けよう")+button("裁判長に作り直してもらう"));
    root.querySelectorAll("button").forEach((btn,i)=>btn.onclick=()=>{
      phase="end";
      hit("fanfare");
      draw(i?"tanuki":"konta","第１話　解決",endings[i][1],endings[i][0],button("タイトルに戻る")+button("もう一度遊ぶ"),misses||usedHint?"証拠を３つ見つけた！":"一発で全問正解！　きみは名弁護人だ。");
      const [back,replay]=root.querySelectorAll("button");
      back.onclick=close;
      replay.onclick=()=>{index=misses=0;usedHint=false;hit();intro()};
    });
  }
  let usedHint=false;
  intro();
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
    if(phase==="choose" && neutral===lift && lifted && !hintShown &&
        neutralTrack===(data.tracks?.[lift]??null))hint();
    if(canSubmit && ready && events.some(e=>e.type==="hand"))reveal();
    const direction=DIRECTIONS[look]||"center";
    status(data,direction);
    return direction;
  },()=>stopped || !dialog.open || globalThis.document?.hidden ? "rest" : root.querySelector(".casePartner").dataset.mood);
  return ()=>{stopped=true;disconnect?.()};
}
