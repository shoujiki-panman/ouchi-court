// GPT-Live の法廷を開く（サーバー側）。ブラウザの SDP offer を、鍵を持つこちらから POST /v1/live/sessions に渡し、answer を返す。
// 手元の rdk/server.cjs と Cloudflare Worker の両方が使う。モデル・道具・待ち方はここで決め、ブラウザからは変えられない。
// https://developers.openai.com/api/docs/guides/voice-webrtc?api=live
export const GPT_LIVE_MODEL = "gpt-live-1.2";
export const GPT_BACKEND_MODEL = "gpt-6-luna";

const BACKEND = `あなたは家庭の裁判ごっこの裏方。声で話すのは書記官タヌ吉で、あなたは道具を選ぶだけ。
- 子どもか親が「判決お願いします」とはっきり頼んだときだけ call_judge を呼ぶ。それより前には呼ばない。
- 子どもが「調べて」「証拠がほしい」とはっきり頼んだときだけ investigate を呼ぶ（1回の裁判で2回まで）。
- 写真が届いたら、写っている物を日本語の短い1文で伝える。人の顔や、だれなのかには触れない。
- 道具の結果には書記官への指示が書いてある。勝ち負けや罰を変えず、日本語で短く伝える。
- どれにも当てはまらなければ、道具を使わず「続きを聞く」とだけ返す。`;

const str = (description) => ({ type: "string", description });
const TOOLS = [
  {
    type: "function",
    name: "call_judge",
    description: "「判決お願いします」と頼まれたときだけ呼ぶ。3人の判事が合議し、裁判長タヌキが判決を言い渡す。",
    parameters: {
      type: "object",
      properties: { plaintiff: str("原告の名前"), defendant: str("被告の名前"), summary: str("争点と双方の言い分を3文で。証拠品があればそれも") },
      required: ["plaintiff", "defendant", "summary"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "investigate",
    description: "調査官ホー（フクロウの探偵）に調べてもらう。search は調べもの、illustrate はその場面の再現イラスト。",
    parameters: {
      type: "object",
      properties: { query: str("調べること、または再現したい場面（日本語で短く）"), mode: { type: "string", enum: ["search", "illustrate"] } },
      required: ["query", "mode"],
      additionalProperties: false,
    },
  },
];

export function sessionBody({ sdp, instructions, opening }) {
  const text = (v, name, max) => {
    if (typeof v !== "string" || !v.trim() || v.length > max) throw Object.assign(new Error(`${name} が正しくありません`), { status: 400 });
    return v;
  };
  return {
    session: {
      model: GPT_LIVE_MODEL,
      instructions: text(instructions, "instructions", 12000),
      input: [{ type: "message", role: "developer", content: [{ type: "input_text", text: text(opening, "opening", 4000) }] }],
      audio: { output: { voice: "shida" } },
      speech_eagerness: "low", // 考えて黙っている子に、早く返しすぎない
      store: false,
      delegation: {
        type: "responses",
        responses: { model: GPT_BACKEND_MODEL, instructions: BACKEND, tools: TOOLS, tool_choice: "auto", parallel_tool_calls: false },
      },
    },
    transport: { type: "webrtc", sdp: text(sdp, "sdp", 64000) },
  };
}

export async function openGptLive(key, input, fetcher = fetch) {
  if (!key) throw Object.assign(new Error("OpenAI の API キーがまだ設定されていません"), { status: 503 });
  const body = JSON.stringify(sessionBody(input ?? {}));
  const r = await fetcher("https://api.openai.com/v1/live/sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body,
  });
  const j = await r.json().catch(() => ({}));
  // OpenAI のエラー文には鍵の一部が入ることがあるので、画面には種類だけ返す
  if (!r.ok) throw Object.assign(new Error(`GPT-Live を開けませんでした（${r.status} ${j.error?.code ?? j.error?.type ?? ""}）`), { status: 502 });
  if (j.transport?.type !== "webrtc" || !j.transport.sdp) throw Object.assign(new Error("GPT-Live の返事が読めませんでした"), { status: 502 });
  return { sdp: j.transport.sdp };
}
