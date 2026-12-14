import {household} from "./partner.js";
// 法廷の効果音を、ブラウザの中で音から作る（素材ファイルを配らないため）。
// 開廷のファンファーレ・審議中のドラムロール・判決のシンバル・木槌。

const noise = (ctx, seconds) => {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
};

function hit(ctx, at, { freq = 800, type = "lowpass", decay = 0.12, gain = 0.6 } = {}, dest = ctx.destination) {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx, decay + 0.05);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + decay);
  src.connect(f).connect(g).connect(dest);
  src.start(at);
  return src;
}

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

export const sfx = {
  // 木槌を2回
  async gavel(ctx) {
    const t = ctx.currentTime + 0.05;
    hit(ctx, t, { freq: 600, decay: 0.15, gain: 0.9 });
    hit(ctx, t + 0.35, { freq: 600, decay: 0.15, gain: 0.9 });
    await wait(0.6);
  },
  // 開廷のラッパ（ド・ミ・ソ・ド）
  async fanfare(ctx) {
    if (ctx.state === "suspended") await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
    const t = ctx.currentTime + 0.05;
    [523, 659, 784, 1047].forEach((hz, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz;
      const g = ctx.createGain();
      const at = t + i * 0.18;
      const len = i === 3 ? 0.6 : 0.16;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.15, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + len + 0.05);
    });
    await wait(1.2);
    await this.gavel(ctx);
  },
  // 審議中のドラムロール（止めるまで続く。最長 seconds 秒）
  drumroll(ctx, seconds = 6) {
    const srcs = [];
    const t = ctx.currentTime + 0.05;
    for (let i = 0; i < seconds * 16; i++) srcs.push(hit(ctx, t + i / 16, { freq: 1800, type: "bandpass", decay: 0.06, gain: 0.25 + 0.2 * (i / (seconds * 16)) }));
    return { stop: () => srcs.forEach((s) => { try { s.stop(); } catch {} }) };
  },
  // Wood, a spoon against a cup, and the wobble of a pudding.
  motif(ctx,notes,delay=0){
    if(!notes.length)return;
    const start=ctx.currentTime+.01+delay;
    notes.forEach((note,i)=>{
      const at=start+.26*i;
      const hz=[292,1174.66,587.33][note];
      const length=[.13,.35,.24][note];
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type=note===0?"triangle":"sine";
      o.frequency.setValueAtTime(hz,at);
      if(note===2){
        o.frequency.linearRampToValueAtTime(330,at+.07);
        o.frequency.linearRampToValueAtTime(660,at+.15);
      }
      g.gain.setValueAtTime(.0001,at);
      g.gain.linearRampToValueAtTime(.2,at+.006);
      g.gain.exponentialRampToValueAtTime(.0001,at+length);
      o.connect(g).connect(ctx.destination);
      o.start(at);o.stop(at+length+.01);
      if(!note)hit(ctx,at,{freq:700,type:"bandpass",decay:.09,gain:.6});
    });
  },
  partnerCall(ctx){
    const notes=household.notes;
    if(notes.length)this.motif(ctx,notes);
    else this.spot(ctx);
  },
  // 「そ・こ・ヘン！」の三音。録音やマイクを使わない。
  spot(ctx) {
    const t=ctx.currentTime+.008;
    for(const [when,hz,length] of [[0,523,.08],[.085,659,.08],[.21,1047,.32],[.21,523,.3]]){
      const at=t+when, o=ctx.createOscillator(), g=ctx.createGain();
      o.type="triangle";
      o.frequency.setValueAtTime(hz,at);
      o.frequency.exponentialRampToValueAtTime(hz*1.08,at+length*.55);
      g.gain.setValueAtTime(.001,at);
      g.gain.linearRampToValueAtTime(.19,at+.009);
      g.gain.exponentialRampToValueAtTime(.0001,at+length);
      o.connect(g).connect(ctx.destination);
      o.start(at);o.stop(at+length+.01);
    }
    hit(ctx,t+.21,{freq:2400,type:"bandpass",decay:.13,gain:.46});
  },
  // 反論の和音
  async objection(ctx) {
    const t = ctx.currentTime + 0.02;
    [196, 247, 294, 392].forEach((hz) => {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.55);
    });
    hit(ctx, t, { freq: 3000, type: "highpass", decay: 0.3, gain: 0.4 });
    await wait(0.5);
  },
  // ずっと鳴る法廷ビート（tempo を上げると速くなる）。止めるまで続く
  beat(ctx) {
    // 音量のつまみを1つ通す。人が話す番は小さくする（マイクが拾うと、AI が「まだ話している」と思って返事をしなくなる 10/15）
    const master = ctx.createGain();
    let lvl = 0; // 最初は無音。盛り上がったら上げる
    master.gain.value = 0;
    master.connect(ctx.destination);
    let bpm = 92, on = true, n = 0;
    const loop = () => {
      if (!on) return;
      const t = ctx.currentTime + 0.02;
      hit(ctx, t, { freq: 140, type: "lowpass", decay: 0.18, gain: n % 4 === 0 ? 0.5 : 0.28 }, master);
      if (n % 2 === 1) hit(ctx, t, { freq: 4000, type: "highpass", decay: 0.05, gain: 0.12 }, master);
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = [55, 55, 58.27, 51.91][Math.floor(n / 4) % 4];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.25);
      n++;
      setTimeout(loop, 60000 / bpm / 2);
    };
    loop();
    return {
      stop: () => (on = false),
      faster: (to) => (bpm = Math.min(170, to)),
      loud: (yes) => master.gain.setTargetAtTime((yes ? 1 : 0.06) * lvl, ctx.currentTime, 0.15),
      level: (v) => {
        lvl = v;
        master.gain.setTargetAtTime(0.06 * lvl, ctx.currentTime, 0.4);
      },
      get bpm() { return bpm; },
    };
  },
  // 観客のどよめき（ざわっ）
  crowd(ctx, gain = 0.25) {
    const t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx, 1.2);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 900;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  },
  // 点数が入った「ピロン」
  coin(ctx) {
    const t = ctx.currentTime + 0.01;
    [988, 1319].forEach((hz, i) => {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.12);
      o.connect(g).connect(ctx.destination);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.14);
    });
  },
  // 法廷のBGM（魔王魂の曲）：盛り上がりで 落ち着き→議論→白熱 を切りかえる。人が話す番は小さく（マイクが拾うと返事が止まる）
  bgm(ctx, report=()=>{}, startMuted=false) {
    let current, audio, backup, timer, playing=true, stopped=false, loud=false, muted=startMuted;
    function clear(){
      clearTimeout(timer);
      if(audio){audio.onplaying=audio.onerror=null; audio.pause();audio=null}
      backup?.stop();backup=null;
    }
    function volume(){
      if(audio)audio.volume=loud ? .34 : .14;
      backup?.loud(loud);
    }
    function play(k,force=false){
      if(stopped || !force && k===current)return;
      current=k;clear();
      if(muted||!playing){report(muted?"BGM オフ":"BGM 一時停止");return}
      const a=audio=new Audio("bgm/"+k+".mp3");
      a.loop=true;
      volume();
      report("BGM 読込中");
      const fallback=()=>{
        if(audio!==a)return;
        clear();
        backup=thisBeat(ctx);
        backup.level(.8);
        backup.faster({calm:90,debate:115,hot:145}[k]);
        volume();
        report(ctx.state==="suspended"?"BGM 再生する":"BGM 内蔵伴奏・再試行");
      };
      a.onerror=fallback;
      a.onplaying=()=>{if(audio===a){clearTimeout(timer);report("BGM オン")}};
      timer=setTimeout(fallback,5000);
      a.play().catch(fallback);
    }
    const thisBeat=this.beat.bind(this);
    play("calm");
    return {
      stop(){stopped=true;clear();report("BGM 終了")},
      faster(){},
      level(v){play(v>=1?"hot":v>=.5?"debate":"calm")},
      loud(yes){loud=yes;volume()},
      pause(){playing=false;play(current,true)},
      resume(){playing=true;play(current,true)},
      toggle(){
        ctx.resume().catch(()=>{});
        muted=backup?false:!muted;
        play(current,true);
      },
      get track(){return current}
    };
  },
  // 論破のガラスが割れる「パリーン」（高い音のかけらをばらまく）
  glass(ctx) {
    const t = ctx.currentTime + 0.01;
    hit(ctx, t, { freq: 5000, type: "highpass", decay: 0.5, gain: 0.6 });
    for (let i = 0; i < 9; i++) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = 2200 + Math.random() * 3800;
      const g = ctx.createGain();
      const at = t + Math.random() * 0.25;
      g.gain.setValueAtTime(0.06, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 0.3);
    }
  },
  // ルーレットの「カッ」
  tick(ctx) {
    hit(ctx, ctx.currentTime + 0.01, { freq: 2500, type: "bandpass", decay: 0.03, gain: 0.35 });
  },
  async cymbal(ctx) {
    hit(ctx, ctx.currentTime + 0.02, { freq: 6000, type: "highpass", decay: 1.2, gain: 0.5 });
    await wait(0.8);
  },
};
