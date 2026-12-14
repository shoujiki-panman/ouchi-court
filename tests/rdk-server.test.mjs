import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import serve from '../rdk/server.cjs';
import fs from 'node:fs';
test("loopback game, audio ranges and host checks",async t=>{
  const server=http.createServer(serve);
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  t.after(()=>server.close());
  const get=(path,host="127.0.0.1:8899")=>new Promise((resolve,reject)=>{
    http.get({hostname:"127.0.0.1",port:server.address().port,path,headers:{host,range:"bytes=0-9"}},res=>{
      res.resume();resolve(res.statusCode);
    }).on('error',reject);
  });
  assert.equal(await get('/'),206);
  assert.equal(await get('/arcade.css'),206);
  assert.equal(await get('/arcade.js'),206);
  assert.equal(await get('/','not-local'),403);
  assert.equal(await get('/../server.cjs'),404);
  for(const song of ['calm','debate','hot']){
    const route='/bgm/'+song+'.mp3';
    if(fs.existsSync('public'+route))assert.equal(await get(route),206);
    else t.diagnostic('local track missing: '+song);
  }
});
