// Open the audio path from the game-start click, before token or topic requests.
// Only an explicit click/keypress retries a suspended output.
export function activate(ctx) {
  if (ctx && ctx.state !== "running" && ctx.state !== "closed") {
    ctx.resume().catch(() => {});
  }
}

// Play the original MP3s on the same user-activated output as the live host.
// Preserve the original game's volume fades, loops, and resume position.
export function track(ctx, url) {
  let buffer, source, gain, playing = false, volume = 1, offset = 0, since = 0, turn = 0;
  const release = () => {
    if (!source) return;
    source.onended = null;
    source.stop();
    source.disconnect();
    gain.disconnect();
    gain = source = null;
  };
  return {
    loop: false,
    get volume() { return volume; },
    set volume(n) { volume = n; if (gain) gain.gain.value = n; },
    get paused() { return !playing; },
    get pending() { return playing && !source; },
    async play() {
      if (playing) return;
      playing = true;
      const attempt = ++turn;
      try {
        if (!buffer) {
          const response = await fetch(url);
          if (turn !== attempt) return;
          const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
          if (!response.ok || (mime !== "audio/mpeg" && mime !== "audio/mp3")) throw Error("音源を読み込めません");
          const decoded = await ctx.decodeAudioData(await response.arrayBuffer());
          if (turn !== attempt) return;
          buffer = decoded;
        }
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = this.loop;
        gain = ctx.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(ctx.destination);
        source.onended = () => {
          if (turn !== attempt) return;
          playing = false;
          offset = 0;
          release();
          this.onended?.();
        };
        since = ctx.currentTime;
        source.start(0, offset);
      } catch (e) {
        if (turn !== attempt) return;
        playing = false;
        release();
        throw e;
      }
    },
    pause() {
      ++turn;
      playing = false;
      if (source) offset = (offset + ctx.currentTime - since) % buffer.duration;
      release();
    }
  };
}
