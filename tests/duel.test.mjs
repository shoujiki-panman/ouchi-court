import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel,moves} from '../public/duel.js';
test("only arguments consume a turn, repetition and passing give zero",()=>{
  const d=new Duel();
  for(const t of ["論破！","ちょっと待って","ヒント","アオです","そこ、ヘン！"])assert.equal(d.submit(0,t,"アオ"),null,t);
  assert.equal(d.submit(0,"昨日２回呼んだよ").amount,20);
  assert.equal(d.submit(0,"また呼んだ"),null);
  d.submit(1,"絶対聞こえていない");
  assert.match(d.tip(0),/例外/);
  assert.equal(d.submit(0,"でも昨日2回呼んだ").amount,0);
  d.submit(1,"パス");
  assert.equal(d.submit(0,"今朝は時計を見た").amount,40);
  d.submit(1,"パス");
  assert.equal(d.done,true);
  assert.equal(d.result,0);
  assert.equal(d.submit(0,"延長！"),null);
});
test("evidence requires a submission; reversal and contradiction are mutually exclusive",()=>{
  const tags=(s,o="",photo=false)=>moves(s,o,[],photo).map(x=>x[0]);
  assert.deepEqual(tags("写真に時間が写ってる"),[]);
  assert.deepEqual(tags("写真に時間が写ってる","",true),["証拠"]);
  assert.deepEqual(tags("ヘッドホンをしてたから聞こえたとは限らない","絶対聞こえた"),["理由","切り返し"]);
  assert.deepEqual(tags("昨日は返事したよ","一度も返事してない"),["具体例","矛盾発見"]);
});
