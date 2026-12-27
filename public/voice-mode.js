// 書記官の声を、Gemini Live と GPT-Live のどちらに任せるかを選ぶ。既定は今までどおりの Gemini。
//   gemini      … 今までどおり（1.3 秒の沈黙で返事を始める）
//   gemini-wait … Gemini のまま、3.5 秒の沈黙まで返事を待つ（比べる用）
//   gpt         … GPT-Live。沈黙の秒数では区切らず、speech_eagerness=low で待つ
// 今は「ふたりで対戦」だけ。ひとりで挑戦は、いつも今までどおり。
export const VOICES = { gemini: "Gemini（今まで）", "gemini-wait": "Gemini（長めに待つ）", gpt: "GPT-Live" };
const KEY = "ouchi-court-voice";

export const isLocal = (location) => ["127.0.0.1", "localhost"].includes(location.hostname);

// URL の ?voice= が優先。選んだ値を覚えるのは、手元で動かしているときだけ（公開中の画面は変えない）
export function pickVoice(location, storage) {
  const asked = new URLSearchParams(location.search).get("voice");
  if (Object.hasOwn(VOICES, asked ?? "")) return asked;
  if (!isLocal(location)) return "gemini";
  let saved = null;
  try { saved = storage?.getItem(KEY); } catch {}
  return Object.hasOwn(VOICES, saved ?? "") ? saved : "gemini";
}
export function saveVoice(storage, voice) {
  try { storage.setItem(KEY, voice); } catch {}
}

export function silenceMs(mode, voice) {
  if (mode === "solo") return 2500;
  return voice === "gemini-wait" ? 3500 : 1300;
}

// ひとりで挑戦：「考え中」を番の終わりと取り違えないための決まり（gemini-wait と gpt の両方に同じ文を渡して比べる）
export const WAIT_RULES = `待ち方（この決まりを優先する）:
- 子どもが黙っているのは、考え中か、言葉を探しているとき。黙っているだけでは番を終わりにしない。次の人に振らない。急かさない。
- 「えっと」「あのね」「〜だけど」「〜だから」で止まったら、まだ途中。続きを待つ。
- 話している間は相づちも入れずに聞く。言い終わったとはっきり分かってから受ける。
- 「言い直します」と言われたら、直前の発言はなかったことにして、同じ人の話を最初から聞く。`;

// ふたりで対戦：沈黙の時間は画面（pace.js）が計る。書記官は、番を飛ばさず、間のびもさせない
export const PACE_RULES = `間の取り方（この決まりを優先する）:
- 言い終わったら、間をあけずに短く受けて、すぐ次の人へ振る。
- 黙っている時間は画面が計っている。ヒントやパスの知らせが来るまで、自分から声をかけない。次の人に振らない。
- 「えっと」「あのね」「〜だけど」で止まったら、まだ途中。続きを聞く。
- 「言い直します」と言われたら、直前の発言はなかったことにして、同じ人の話を最初から聞く。
- 次の番の人だけに話しかける。番ではない人の言葉には答えない。`;

// 「言い直します」で終わったか。書き起こしは細切れで届くので、つなげた文の末尾で見る
export const wantsRedo = (text) =>
  /(?:(?:^|[、。！？!?\s])(?:やっぱり)?(?:最初から)?言い直す|言い直します|言い直させて(?:ください)?)[、。！？!?\s]*$/u.test(String(text));
