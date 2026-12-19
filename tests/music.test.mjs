import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { sfx } from "../public/sfx.js";

function fixture(t, muted = false) {
  const requests = [], started = [], errors = [];
  const ctx = {
    currentTime: 0, destination: {},
    decodeAudioData: async url => ({ url, duration: 12 }),
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBufferSource: () => ({
      connect(gain) { return this.out = gain; },
      start(_, offset) { this.offset = offset; started.push(this); },
      stop() { this.stopped = true; }, disconnect() {},
    }),
  };
  t.mock.method(globalThis, "fetch", url => new Promise(resolve => {
    requests.push({
      url, complete: type => resolve({
        ok: true, headers: new Headers({ "content-type": type }), arrayBuffer: async () => url,
      }),
    });
  }));
  const music = sfx.bgm(ctx, muted, (error, key) => errors.push({ error, key }));
  t.after(() => music.pause());
  return { ctx, music, requests, started, errors };
}

test("mute is independent of game pause, and tracks change while muted", async t => {
  const { ctx, music, requests, started } = fixture(t, true);
  music.level(0.5);
  assert.equal(requests.length, 0);
  music.pause();
  assert.equal(music.toggle(), false);
  assert.equal(requests.length, 0);
  music.resume();
  assert.equal(requests[0].url, "bgm/debate.mp3");
  requests[0].complete("Audio/MPEG; charset=binary");
  await settle();
  assert.equal(started.length, 1);
  ctx.currentTime = 13.5;
  assert.equal(music.toggle(), true);
  assert.ok(started[0].stopped);
  music.pause();
  music.resume();
  assert.equal(started.length, 1);
  assert.equal(music.toggle(), false);
  assert.equal(started[1].offset, 1.5);
  music.toggle();
  music.level(1);
  assert.equal(requests.length, 1);
  music.toggle();
  assert.equal(requests[1].url, "bgm/hot.mp3");
});

test("HTML fallback is not audio and unmuting retries the failed track", async t => {
  const { music, requests, started, errors } = fixture(t);
  requests[0].complete("text/html; charset=utf-8");
  await settle();
  assert.equal(started.length, 0);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].key, "calm");
  assert.ok(music.muted);
  assert.equal(music.toggle(), false);
  assert.equal(requests[1].url, requests[0].url);
  requests[1].complete("audio/mp3");
  await settle();
  assert.equal(started.length, 1);
  assert.equal(music.muted, false);
});

test("loads that finish after a switch, mute or stop cannot play or report a stale error", async t => {
  const { music, requests, started, errors } = fixture(t);
  music.level(0.5);
  music.toggle();
  music.toggle();
  music.stop();
  requests[0].complete("text/html");
  requests[1].complete("audio/mpeg");
  requests[2].complete("audio/mp3");
  await settle();
  assert.deepEqual(started, []);
  assert.deepEqual(errors, []);
});
