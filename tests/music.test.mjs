import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sfx} from '../public/sfx.js';
test("failed audio loads use built-in rhythm and can retry original",async()=>{
 let fail=true, label, stopped=0;
 globalThis.Audio=class{
  play(){if(fail)return Promise.reject(Error("missing"));this.onplaying();return Promise.resolve()}
  pause(){}
 };
 const ctx={state:"running",resume:async()=>{}};
 const audio=sfx.bgm.call({beat:()=>({stop(){stopped++},faster(){},level(){},loud(){}})},ctx,msg=>label=msg);
 await Promise.resolve();
 assert.match(label,/内蔵伴奏/);
 fail=false;audio.toggle();
 assert.equal(stopped,1);assert.match(label,/オン/);
 audio.level(.5);assert.equal(audio.track,"debate");
 audio.stop();
 delete globalThis.Audio;
});
