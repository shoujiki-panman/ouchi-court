// 考える時間の時計（ふたりで対戦）。急かしすぎず、止まりもしないための秒数は、ぜんぶここで決める。
//   だまって hint 秒 → ヒントを1つ → さらに pass 秒 → パスで次の人へ。最後の countdown 秒だけ、数字を見せる。
//   声が出たら数え直し。書記官が話している間と、口が動いている間は止まる。「待って」で more 秒のびる。
export const PACE = {
  hint: 6000,
  pass: 8000,
  countdown: 5000,
  more: 15000,
  unanswered: 5000, // 話し終えたのに、書記官が返事をしないとき
  cap: 45000, // 雑音や「えっと」のくり返しで、番が終わらなくなるのを防ぐ
};
export class Pace {
  constructor(limits = PACE) {
    this.limits = limits;
    this.begin(0);
  }
  begin(now) {
    this.turnAt = this.from = this.last = now;
    this.hinted = false;
    this.extra = 0;
  }
  // 時計を止める（呼ばれている間だけ）
  hold(now) {
    const d = now - this.last;
    this.from += d;
    this.turnAt += d;
    this.last = now;
  }
  // 声が出た：いまの段の最初から数え直す。長すぎる番では、もう数え直さない
  restart(now) {
    this.last = now;
    if (now - this.turnAt >= this.limits.cap) return false;
    this.from = now;
    return true;
  }
  // 「待って」
  more(now) {
    this.restart(now);
    this.extra = this.limits.more;
  }
  left(now) {
    return (this.hinted ? this.limits.pass : this.limits.hint) + this.extra - (now - this.from);
  }
  // 残り5秒の数字（それより前と、ヒントの前は null）
  count(now) {
    const ms = this.left(now);
    return this.hinted && ms > 0 && ms <= this.limits.countdown ? Math.ceil(ms / 1000) : null;
  }
  check(now) {
    this.last = now;
    if (this.left(now) > 0) return null;
    const event = this.hinted ? "pass" : "hint";
    this.from = now;
    this.extra = 0;
    this.hinted = true;
    return event;
  }
}

// 番ではない子の割り込み。口の動きとマイクの声が両方そろい、続いたときだけ。迷ったら注意しない。
export class Order {
  warned = [0, 0];
  since = null;
  coolUntil = -Infinity;
  // speaker: 声と口元が一致した席（-1 = 分からない）、turn: いまの番の席、turnFor: 番になってからの時間
  sample(speaker, turn, turnFor, now) {
    if (speaker !== 1 - turn || turnFor < 1500 || now < this.coolUntil) {
      this.since = null;
      return 0;
    }
    this.since ??= now;
    if (now - this.since < 450) return 0;
    this.since = null;
    this.coolUntil = now + 4000;
    return ++this.warned[speaker]; // 1回目は注意、2回目からは相手に点
  }
}
