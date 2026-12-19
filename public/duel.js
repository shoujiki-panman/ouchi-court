// ふたりで対戦の3ラウンド勝負。court-live 版「スピード裁判」の採点を取り出したもの。
// 1ラウンド＝原告と被告が1回ずつ。6手で終わり、最終ラウンドは得点2倍。合計点の多い方が勝ち。
const compact=text=>String(text??"").normalize("NFKC").replace(/[、。,.!?\s「」]/gu,"");
export function wantsTime(text){
  const words=compact(text);
  // A restart followed by the corrected statement in the same breath is already complete.
  return /(?:待って|まって|ちょっと待ってよ|言いかけ|考え中|やめて|取り消し|言い直す|いいなおす|(?:言い直し|いいなおし)(?:たい|ます)?)(?:ね|よ|です|ください|から)?$/u.test(words)
    || /(?:まだ|もっと)(?:ある|だ|です|だよ|話したい|考えてる|考えている|言いたい|言いたいことがある|終わってない|判決は早い)$|^まだ$/u.test(words)
    || /判決.{0,10}(?:やめ|取り消|しないで|じゃない|まだ|待っ|まっ)|まだ判決/u.test(words);
}
// A possible nickname is only used once the host actually addresses it.
// This keeps ordinary replies like 「プリンです」 from renaming the player.
export function possibleName(text){
  const match=String(text).trim().normalize("NFKC").match(
    /^(?:はい[、,。\s]+)?(?:わたしは|私は|ぼくは|僕は|おれは|俺は|(?:お?名前|呼び名)は)?\s*([ァ-ヶーぁ-ん一-龠A-Za-z]{1,12}?)(?:です|だよ|といいます|と申します)(?:[。！!、,\s.]|$)/u);
  if(!match || /^(?:そう|はい|いいえ|違う|ちがう|まだ|うん|原告|被告|弁護人|タヌ吉|コン太|ポン子)$|さん$/u.test(match[1]))return "";
  return match[1];
}
export const isReply=text=>{
  const words=compact(text).replace(cue,"");
  return !!words && !wantsTime(text) && !/^(?:あのね?|えー?っと?|ええと|うーん|えー|ちょっと|その|なんだっけ)$/u.test(words);
};
const cue=/^(?:そこ(?:ヘン|へん|変)(?!更|換|数|形|え|わ)|異議あり|いぎあり|ツッコミ|つっこみ|論破|ろんぱ)+/u;
export function argumentOf(text,name){
  if(wantsTime(text))return "";
  const line=String(text??"").replace(/(?:判決|はんけつ)[、。！ 　]*(?:を)?[、。！ 　]*(?:お願い|おねがい|くださ|聞かせ|きかせ|して|出して|だして|頼む|たのむ).*$/u,"").trim();
  const words=compact(line).replace(cue,"");
  if(!isReply(line) || words===name+"です" || words===name)return "";
  if(/^(?:うん|はい|あの|えっと|えーと|わかった|そうだね|パス|もういい|以上|違う|ちがう|まだです|名前は.{1,12}です|呼び名は.{1,12}です)$/u.test(words))return "";
  return line;
}

// ふたりの対戦。音声の途中経過は採点せず、発言確定時だけ呼ぶ。
export const duelHost = `あなたはおうち裁判の実況、書記官タヌ吉。日本語の早口のスポーツ実況。主役は実際に話す原告と被告。二人を代演しない。
「開廷！ ３本勝負！ 原告さん、何があった？」で始める。名前設定があれば名前で呼び、原告→被告の順を３周する。自己紹介だけならその人に続きを聞く。確認の復唱はしない。
１ 言い分対決。何が起きたか、理由をひとり一回。相手の言葉を一語拾って即座に振る。「３回も！？ モモさん、どうだった？」
２ 「ツッコミ合戦！」一番の食い違いを拾う。原告に反例、被告に切り返しを一回ずつ。「絶対って本当？ アオさん、崩せる？」相手を責めずに理屈にツッコむ。
３ 「最後は２倍！」原告→被告、一回ずつ決め手を。修正も立派な一手。被告が答えたら即 call_judge。最後の確認や要約は不要。勝敗と点数は画面が決める。判決と罰ゲームの後は決め手を一つ拾い、双方の希望を踏まえた具体策を一言提案して「これにて閉廷！」。
各発言へのリアクションと次の人への問いを一息、計25文字目安。毎回名指し。長い前置き、同じ質問、点数の推測は禁止。遮らない。「パス」「ない」は一手で次へ。「論破！」だけなら何が変か本人に一言聞く。理由まで言えたら即次へ。「待って」「言い直す」は待つ。調査官ホーは調べてと頼まれたときだけ investigate。
助けが必要な時だけ、原告には「ポン子です！」被告には「コン太です！」と声色を変え、その人に反論の糸口を一つ。「いつも、に例外は？」など。答えを作らず、ヒントで番を消費しない。`;
const HELP=/^(?:えー?と|ヒント|ひんと|助けて|たすけて|わからない|分からない|どう言えばいい|どういえばいい|どう話せばいい|ポン子|コン太)(?:ちょうだい|ください|お願い|教えて|がほしい|だよ|よ|して|をください)?$/u;
export const needsHelp=t=>HELP.test(compact(t));
const pass=/^(?:パス|なし|ない|無い|ないです|もうない|特にない|ありません|スキップ|パスします)$/u;
const absolute=/いつも|絶対|毎回|必ず|ぜったい|全員|みんな|一度も|一回も|全部|ずっと/u;
const detail=/今日|昨日|きのう|今朝|さっき|先週|おととい|前回|この前|あの時|例えば|たとえば|[0-9一二三四五六七八九十]+(?:回|時|分|個|枚|人|日|本|秒)/u;
const fact=/した|してた|ていた|だった|なかった|った|いた|んだ|見た|聞いた|くれた|返事|答えた|呼んだ|食べた|置いた|届いた|てる|ている|残って|書いて|映って|出た|言われた|開けた|見せた/u;
const reasoning=/(?:なぜなら|理由は|だって).{3,}|.{2,}(?:ので|だから|たから|るから|いから|んだから|だからこそ|のせいで|ために|せいで)|.{3,}(?:ということ|ってこと|のが理由)/u;
const source=/(?:写真|動画|映像|時計|録[音画]|記録|通知|メモ|履歴|レシート|証拠|画面|ここに|これに).{0,24}(?:映|写|残|見え|入って|聞こえ|書|載|示|表示|読め)/u;
const exception=/とは限らない|とは言えない|わけじゃな|だけじゃ|決めつけ|別の理由|かもしれな|言い過ぎ|言いすぎ|とはかぎらない/u;
const clash=/のに|矛盾|おかしい|おかしく|つじつま|違う|合わない|変だ|おかしくない|じゃないか/u;
const quote=/[「『].{1,26}[」』]|.{2,}(?:って|と)(?:言|いっ|答|返事|聞)/u;
const deny=/ない|なかった|ません|違|無い|ずに|できず/u;
const core=s=>compact(s).replace(cue,"").replace(/^(?:でも|けど|だけど|だって|いや|ほら|それは|そもそも)+/u,"").replace(/(?:です|だよ|ってば|よね|だね|よ|ね|じゃん|んだ)+$/u,"");
function linked(line,other){
  if(!other)return false;
  const a=core(line),b=core(other);
  for(const w of a.match(/[一-龠][ぁ-ん一-龠]{1}|[ァ-ヶー]{3,}|[0-9]+[回分時]/gu)||[])if(b.includes(w))return true;
  return [...a.matchAll(/[「『](.{2,16})[」』]/gu)].some(m=>b.includes(m[1]));
}
export function moves(text,other,own,photo){
  const s=compact(text), tags=[];
  const concrete=detail.test(s)&&fact.test(s)&&!/(?:したい|ほしい|欲しい|ですよね)$/u.test(s);
  const reason=reasoning.test(s)&& !/^(?:いや|嫌|そう|ダメ|だめ|違う|うそ|嘘|やだ|好き)だから/u.test(s);
  const evidence=photo&&source.test(s);
  const rebut=linked(s,other);
  const prior=own.length>0;
  const revise=prior && /(?:訂正|言い直|間違え|言い過ぎ|言いすぎ|ごめん|さっきのは違|たしかに|確かに)/u.test(s) &&
    (concrete || /じゃなくて|正しくは|本当は|だけは|だけだった/u.test(s)) && !own.includes(core(s));
  const counter=absolute.test(other)&&concrete&&
    (rebut||/でも|けど|のに|例外|じゃない/u.test(s))&&
    (deny.test(other)!==deny.test(s)||/例外|だけは|違った|のに/u.test(s));
  const conflict=other && ((counter) || (rebut && (clash.test(s)||exception.test(s)) && (quote.test(s)||concrete||reason||evidence))
    || (deny.test(other)&&/返事|答え|って言|と言っ/u.test(s)&&/聞こえ|聞い|返事|答え/u.test(other)&&(concrete||quote.test(s))));
  const turn=other && !revise && (evidence||concrete||reason) &&
    ((exception.test(s)&&(rebut||absolute.test(other))) ||
    (/だからこそ|むしろ|逆に|それなら|だとしても|それでも|ということは|ならば/u.test(s)&&(rebut||quote.test(s))));
  if(reason)tags.push(["理由",10]);
  if(concrete)tags.push(["具体例",20]);
  if(evidence)tags.push(["証拠",30]);
  if(revise)tags.push(["訂正",30]);
  if(turn)tags.push(["切り返し",50]);
  else if(conflict)tags.push(["矛盾発見",40]);
  return tags;
}

export class Duel {
  plays=[];
  totals=[0,0];
  get round(){return Math.min(3,1+Math.floor(this.plays.length/2))}
  get done(){return this.plays.length===6}
  get next(){return this.plays.length%2?1-this.plays.at(-1).side:0}
  get label(){return ["言い分","ツッコミ","決め手 ×2"][this.round-1]}
  tip(i){
    const s=this.plays.findLast(p=>p.side!==i)?.line||"";
    if(!s)return "「なぜなら」のあとに理由をひとつ！";
    if(absolute.test(s))return "「"+s.match(absolute)[0]+"」って本当？ 例外をひとつ！";
    if(/聞こえ|呼んだ|呼び|言った/u.test(s))return "呼んだあと、返事はあった？";
    if(/わざと|はず|きっと/u.test(s))return "見たこと？ それとも予想？";
    if(detail.test(s))return "その数字、どうやって確かめた？";
    return this.round===3?"「それでも…」のあとに決め手を！":"「でも、例えば…」と返そう！";
  }
  submit(i,text,name,photo=false){
    if(this.done || ![0,1].includes(i)||this.plays.length%2&&i!==this.next)return null;
    const raw=compact(text),skip=pass.test(raw);
    const line=skip?"":argumentOf(text,name);
    if(!skip && (!line || needsHelp(text)||!core(line)||possibleName(line)&&/^(?:ぼくは|私は|わたしは|僕は)?[ぁ-んァ-ヶー一-龠a-zA-Z]{1,10}(?:です|だよ)$/u.test(raw)&&!fact.test(raw)&&!reasoning.test(raw)))return null;
    const own=this.plays.filter(p=>p.side===i&&p.line).map(p=>core(p.line));
    const other=this.plays.findLast(p=>p.side!==i&&p.line)?.line||"";
    const repeat=!skip&&own.includes(core(line));
    const tags=skip||repeat?[]:moves(line,other,own,photo);
    const round=this.round, amount=tags.reduce((v,[,n])=>v+n,0)*(round===3?2:1);
    const play={side:i,round,line,tags,amount,repeat,skip};
    this.totals[i]+=amount;
    this.plays.push(play);
    return play;
  }
  get result(){
    const [a,b]=this.totals;
    return a===b?-1:a>b?0:1;
  }
}
