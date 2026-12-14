// Interactive scenery. Every drawing uses the same coordinate space as its HTML targets.
const ink="#221438";
const wrap=(contents,description)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" role="img" aria-label="${description}" stroke="${ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
<defs>
  <pattern id="comicDots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2" fill="#37164c" stroke="none" opacity=".13"/></pattern>
  <linearGradient id="sherbet" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fffcaa"/><stop offset="1" stop-color="#ff8c58"/></linearGradient>
  <linearGradient id="mint" x1="0" y1="0" x2=".85" y2="1"><stop stop-color="#92fff0"/><stop offset="1" stop-color="#4598f7"/></linearGradient>
</defs>${contents}</svg>`;
const at=(x,y,s,d,angle=0)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${d}</g>`;
const label=(x,y,size,text,color=ink,align="middle")=>`<text x="${x}" y="${y}" font-size="${size}" font-weight="900" text-anchor="${align}" fill="${color}" stroke="none">${text}</text>`;
const star='<path d="M0-24Q1-2 18 0Q2 3 0 24Q-3 3-18 0Q-2-3 0-24" fill="#fff5a2" stroke-width="3"/>';
const plate='<ellipse cy="8" rx="94" ry="26" fill="#979adb"/><ellipse rx="98" ry="26" fill="white"/><ellipse rx="70" ry="14" fill="#d7ecff" stroke-width="3"/>';
const pudding=`<g class="jelly"><path d="M-58-75L-77-8C-74 19 72 21 77-8L58-75" fill="#ffbe20"/>
<path d="M-49-63L-59-19Q-45-5-15-6L-14-65" fill="#fff39d" stroke="none"/>
<path d="M-58-75C-64-108 63-108 58-75L62-55Q54-33 34-48Q18-17 5-45Q-8-37-21-46Q-47-22-62-54Z" fill="#a7362b"/>
<path d="M-39-77Q-24-84-7-82" fill="none" stroke="#ffac64" stroke-width="8"/>
<path d="M-27-91L-38-125L-13-113L0-140L15-113L38-125L28-91Z" fill="#ffe039"/>
<path d="M-7-104L0-115L8-104L0-96Z" fill="#ff3281" stroke="none"/></g>`;
const vacuum=`<ellipse cy="32" rx="107" ry="24" fill="#311737" opacity=".23" stroke="none"/>
<path d="M-106-6V18C-95 54 94 54 106 18V-6" fill="#3b395e"/><ellipse cy="-6" rx="106" ry="25" fill="#747baf"/>
<path d="M-78 18L-54 23" stroke="#bcefff"/><path d="M44 26L67 22" stroke="#88ffe2" stroke-width="9"/>${at(0,-16,.94,plate+pudding)}`;
function stack(mood){
  const eyes=mood==="joy"?'<path d="M-54-8Q-39-40-24-8M24-8Q39-40 54-8" fill="none" stroke="#80fff2" stroke-width="9"/>':
   `<g stroke="none" fill="#8afff0"><rect x="-46" y="-22" width="14" height="22" rx="7"/><rect x="32" y="-22" width="14" height="22" rx="7"/></g>`;
  const mouth=mood==="joy"?"M-20 14Q0 36 20 14":mood==="worry"?"M-16 24Q0 10 16 24":"M-15 18H15";
  return `<g class="littlePartner"><ellipse cy="104" rx="102" ry="18" fill="#351934" opacity=".21" stroke="none"/>
    <rect x="-68" y="45" width="136" height="58" rx="20" fill="#999fc4"/><rect x="-68" y="55" width="118" height="44" rx="15" fill="#fbfaf2"/>
    <rect x="-88" y="-83" width="194" height="150" rx="26" fill="#a6b2d1"/>
    <rect x="-100" y="-73" width="188" height="150" rx="25" fill="#fffbed"/>
    <rect x="-89" y="-62" width="166" height="122" rx="19" fill="#10132a"/>
    <path d="M-76-39Q-75-49-64-49H-28" stroke="#454565" fill="none"/>
    <g transform="translate(-6 0)">${eyes}<path d="${mouth}" stroke="#83fff5" stroke-width="6" fill="none"/>
    ${mood==="worry"?'<path d="M-59-36L-32-47M32-47L59-36" stroke="#80fff2" stroke-width="5"/>':''}
    ${mood==="joy"?'<path d="M-63 10H-45M45 10H63" stroke="#ff7298" stroke-width="9"/>':''}</g></g>`;
}
function burst(color){
  return `<path d="M0 0H600V420H0Z" fill="${color}" stroke="none"/>
  <path d="M0 0L316 234L0 60M120 0L316 234L185 0M285 0L316 234L323 0M493 0L316 234L537 0M600 88L316 234L600 137M600 267L316 234L600 314M579 420L316 234L506 420M356 420L316 234L391 420M162 420L316 234L93 420M0 328L316 234L0 383M0 170L316 234L0 198" fill="#fff" opacity=".29" stroke="none"/>
  <path d="M0 0H600V420H0Z" stroke="none" fill="url(#comicDots)"/>`;
}
function message(open){
  return wrap(`${burst("url(#mint)")}<rect x="40" y="24" width="524" height="382" rx="38" fill="${ink}"/>
  <rect x="35" y="16" width="524" height="378" rx="38" fill="#fffbee"/>
  <path d="M40 111H554" stroke-width="4"/>${label(296,79,28,"スタックちゃん")}
  ${label(108,78,25,"15:04")}<rect x="448" y="52" width="54" height="26" rx="5" fill="#43ebbb" stroke-width="4"/><path d="M509 60v10" stroke-width="5"/>
  ${at(112,193,.47,stack("rest"))}
  <path d="M195 142H490Q511 142 511 163V${open?326:254}Q511 ${open?346:277} 490 ${open?346:277}H195Q174 ${open?346:277} 174 ${open?326:254}V214L151 192H174V164Q174 142 195 142" fill="#dcfcf3" stroke-width="4"/>
  ${label(343,197,33,"ぼくがプリンを")}${label(343,245,33,"食べました。")}
  ${open?'<g class="lastPage">'+label(343,287,23,"……って、言ってみたいな。","#b21158")+label(343,323,24,"ぼくにも口があったら。","#b21158")+'</g>':label(296,349,32,"１ / ２　›")}`,
   open?"メッセージの全文。食べてみたいという願いだった。":"午後３時４分、スタックちゃんのメッセージ。ぼくがプリンを食べました。下に１／２の表示。");
}
function room(zoom){
  const scene=`<rect width="600" height="420" fill="#ffd492" stroke="none"/><path d="M0 0H600V420H0Z" fill="url(#comicDots)" stroke="none"/>
    <path d="M-5 233H605V430H-5Z" fill="#e59264"/><path d="M127 236L2 420M309 236L330 420M500 236L600 395M0 315H600" stroke="#bc694b" stroke-width="4"/>
    <path d="M-8 218H608V247H-8Z" fill="#ffe5bb" stroke-width="5"/>
    <rect x="48" y="30" width="187" height="146" rx="7" fill="white"/><rect x="63" y="43" width="157" height="119" fill="#8ed9fa"/>
    <path d="M66 133Q96 98 142 137Q195 94 218 112V159H66" stroke="none" fill="#4dc996"/><path d="M141 47V160M66 98H219" stroke="white" stroke-width="10"/>
    <path d="M340 37Q325 150 348 234H546Q563 122 543 37Z" fill="#ffab44"/>
    <rect x="355" y="48" width="178" height="170" rx="20" fill="#acdcff" stroke-width="4"/>
    <path d="M361 175H528V199Q528 213 513 213H375Q361 213 361 199Z" fill="#b29198" stroke="none"/>
    ${at(448,171,.58,vacuum)}
    <path d="M373 105L412 66M375 128L390 113M512 138L487 163" stroke="white" stroke-width="7"/>
    ${at(155,224,.93,stack("rest"),-6)}
    ${at(377,325,1,plate)}<path d="M477 343L526 310" stroke-width="13"/><ellipse cx="525" cy="310" rx="25" ry="13" fill="#ccddff" transform="rotate(-32 525 310)"/>
    ${at(314,68,.73,star)}`;
  return wrap(zoom?`<g transform="translate(-724 -91) scale(2.3)">${scene}</g>${at(502,101,1.1,star)}${at(108,263,1.2,star)}`:scene,
    zoom?"鏡に映る、王冠プリンをのせた丸いロボ。":"おやつの写真。スタックちゃんの横に空のお皿。奥の鏡に黄色いものが映る。");
}
function map(){
  const rooms=[["ソファ",108,"#f5698f"],["つくえ",300,"#ffb453"],["台所",492,"#7ce4d5"]];
  return wrap(`<rect width="600" height="420" fill="#231941"/>
    <path d="M0 0H600V420H0Z" fill="url(#comicDots)"/>
    <path d="M300 365V147M108 147V251H492V147" stroke="#8979b1" stroke-width="47" fill="none"/>
    <path d="M300 365V147M108 147V251H492V147" stroke="#fff4d0" stroke-width="5" stroke-dasharray="8 16" fill="none"/>
    ${rooms.map(([name,x,fill])=>`<rect x="${x-86}" y="22" width="172" height="130" rx="21" fill="${fill}" stroke="white" stroke-width="4"/>${label(x,136,26,name)}`).join("")}
    <g stroke-width="5"><rect x="59" y="42" width="98" height="50" rx="14" fill="#bd3d75"/><path d="M67 76V65H46V99H170V65H149V76Z" fill="#ffe2e7"/>
    <path d="M258 98V54H342V98M246 52H354" fill="#ae5c52"/><rect x="264" y="61" width="72" height="19" fill="#ffeec4"/>
    <rect x="458" y="35" width="68" height="66" rx="6" fill="white"/><path d="M461 62H523M473 47V51M473 73V86" fill="none"/></g>
    ${at(300,360,.51,vacuum)}${label(300,407,19,"出発","#fff")}`, "下の出発点から上へ行くと十字路。左へ進んで上にソファ、まっすぐ進むとつくえ、右へ進んで上に台所。");
}
export function caseArt(phase,index,ending=0) {
  if(["home","compose","echo","letter"].includes(phase)){
    const lamp='<path d="M-53 0Q-44-56 0-56T53 0Z" fill="#ffbf45"/><path d="M0-56V-102"/><path d="M-21 1Q0 40 21 1" fill="#fff0b6"/>';
    const notes='<path d="M-8 20V-14L29-24V8M-8-4L29-14"/><ellipse cx="-18" cy="20" rx="11" ry="8" fill="#fb5892"/><ellipse cx="19" cy="8" rx="11" ry="8" fill="#ffda60"/>';
    return wrap(`<rect width="600" height="420" fill="#382750"/><path d="M0 0H600V420H0Z" fill="url(#comicDots)"/>
      <rect x="354" y="42" width="208" height="217" rx="9" fill="#161537"/><path d="M455 46V253M360 148H556" stroke="#655584"/>
      <path d="M529 65A32 32 0 1 0 538 116Q503 112 529 65" fill="#fff3b5" stroke="none"/>
      ${at(407,111,.52,star)}${at(512,203,.42,star)}
      <path d="M85 64L-5 332H455L140 64" stroke="none" fill="#ffdfac" opacity=".14"/>${at(116,77,1,lamp)}
      <path d="M-4 291H606V425H-5Z" fill="#92546a"/><path d="M-4 374H606" stroke="#54324b"/>
      ${at(265,205,1.25,stack("joy"),-5)}${at(453,330,.78,plate+pudding,5)}
      ${phase==="letter"?at(105,327,.89,'<rect x="-71" y="-47" width="142" height="94" rx="7" fill="#fff5d3"/><path fill="#ffe484" d="M-67-41L0 9L66-41"/><circle r="15" fill="#ff426a"/>',8):at(112,176,1.3,notes,-15)}
      ${at(387,86,.82,star)}`,"夜の台所でうれしそうに待つスタックちゃん。");
  }
  if(phase==="intro")return wrap(`${burst("#ff527d")}${at(314,206,1.46,stack("worry"),-7)}
   ${at(105,110,.70,plate+pudding,-12)}${at(480,90,1.12,label(0,0,66,"!?","#fff"),16)}
   ${at(146,330,1,'<rect x="-126" y="-37" width="252" height="74" rx="7" fill="#191335" stroke="white"/>'+label(0,15,44,"クビ！？","#ffe336"),-7)}`,"最後のプリンを食べたと疑われたスタックちゃん。");
  if(phase==="taste"){
    return wrap(`${burst("url(#mint)")}
      ${at(319,190,1.53,stack("rest"),8)}
      ${at(132,351,.92,plate+pudding,-7)}
      ${at(505,143,1.05,label(0,0,92,"？","#fff"),13)}${at(114,103,1.24,star)}
      <path d="M429 354L487 314" stroke-width="15"/><ellipse cx="506" cy="301" rx="34" ry="18" fill="#d6f4ff" transform="rotate(-31 506 301)"/>`,
      "こちらをじっと見つめて、味を教えてもらうのを待つスタックちゃん。");
  }
  if(phase==="end"||phase==="verdict"){
    return wrap(`${burst("url(#sherbet)")}${at(281,182,1.29,stack(phase==="end"?"joy":"rest"),-6)}
      ${at(402,330,.98,plate+pudding,3)}${at(87,118,1.4,star)}${at(499,56,.95,star)}${at(183,308,1,star)}
      ${phase==="end"?at(165,344,1,'<rect x="-118" y="-32" width="236" height="64" rx="9" fill="#221438" stroke="white"/>'+label(0,12,31,ending?"ぷるぷる！":"あまい！","#fff692"),-6):""}`, "スタックちゃんと、きみの王冠プリン。");
  }
  const solved=phase==="reveal";
  if(index===0)return message(solved);
  if(index===1)return room(solved);
  return solved?wrap(`${burst("url(#mint)")}
    <rect x="81" y="66" width="438" height="171" rx="47" fill="#bb386b"/>
    <path d="M103 201V154H32V281H568V154H497V201Z" fill="#ff9aad"/>
    <path d="M65 282V314H109V282M488 282V314H532V282" fill="#734452"/>
    <g class="delivery">${at(300,321,1.53,vacuum)}</g>${at(77,126,1.1,star)}${at(517,87,1.4,star)}`,
    "ピンクのソファの前。配達ロボの上に王冠プリンが無事に残っている。"):map();
}
