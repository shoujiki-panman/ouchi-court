// The household shares only story choices and a three-note motif in this browser.
// No camera frames, voice, real names, face measurements or individual identifiers.
const key="ouchi.oyatsu.v1";
const valid=seq=>Array.isArray(seq)&&seq.length===3&&seq.every(n=>Number.isInteger(n)&&n>=0&&n<=2);
export function openBook(storage){
  let last=null, tunes=[], collected=0, temporary=false;
  try{
    storage ??= globalThis.localStorage;
    if(!storage)temporary=true;
    if(storage){
      const data=JSON.parse(storage.getItem(key)||"{}");
      if(data.last===0 || data.last===1){
        last=data.last;
        collected=(data.both===true?3:1<<last);
        if(valid(data.tunes))tunes=data.tunes.slice();
      }
    }
  }catch{temporary=true}
  const save=()=>{
    try{
      storage.setItem(key,JSON.stringify({last,both:collected===3,tunes}));
      temporary=false;
    }catch{temporary=true}
  };
  return {
    get last(){return last},
    get both(){return collected===3},
    get notes(){return tunes.slice()},
    get temporary(){return temporary},
    remember(n){
      if(n!==0 && n!==1)return;
      last=n;collected|=1<<n;save();
    },
    teach(seq){
      if(last===null || !valid(seq))return;
      tunes=seq.slice();save();
    }
  };
}
// The title and the courtroom also share a session if storage is unavailable.
export const household=openBook();
export const tones=["トン","チン","ぷるん"];
export function letters(book){
  const last=book.last;
  return [
    ["stack","きみへ",
      book.both?"あまいと、ぷるぷる。ぼくの味の辞書、もう２つもあるよ。次のページは、きみの好きなおやつに空けてあるんだ。":
      last===0?"あの日の顔、まねしてみたよ。鏡を見たら、ぼくの口の線が初めて、くいっと曲がってた。":
      "あれから、うれしいと体がぷるぷるするんだ。故障かな？　ポン子は「それ、ダンスよ」って。"],
    ["konta","赤いネクタイの裏",
      "弟が生まれた日、ネクタイの裏に「最後まで聞く」って縫ったんだ。弟の話、つい先に答えちゃうから。……今日も、やっちゃったな。"],
    ["ponko","２枚目の紙",
      "昔、コン太と大げんかしてね。仲直りの手紙を２枚書いたの。１枚目は文句でいっぱい。「ごめん」は、２枚目のたった３文字。"],
    ["tanuki","プリン配達１号のひみつ",
      "昔のわしは、みんなにおやつを配る係。座るころには、みんな食べ終わっとった。全員で「いただきます」がしたくて、あのロボを作ったんじゃ。"]
  ];
}
