# 書記官の声を GPT-Live に切り替える

「ふたりで対戦」の声を、手元の画面で3つから選べます。採点・判決・絵・BGM・スタックちゃんの動きは共通です。公開中の画面は今までどおり Gemini です。

| 選択 | 沈黙の扱い |
| --- | --- |
| Gemini（今まで） | 1.3 秒黙ると返事を始める |
| Gemini（長めに待つ） | 3.5 秒黙ると返事を始める |
| GPT-Live | 秒数では区切らない（`speech_eagerness: "low"`） |

## 3ラウンドのスピード裁判

どの声でも進行は同じ。言い分 → ツッコミ合戦 → 決め手（得点2倍）を原告・被告が1回ずつ。6手で画面が判決を始め、合計点の多い方が勝つ。

だまったとき（秒数は `public/pace.js` に1か所だけ）:

1. 6秒で、書記官がヒントを1つ
2. さらに8秒でパス。最後の5秒だけ数字を見せる
3. 声が出たら数え直す。書記官が話している間と、番の子の口が動いている間は止まる
4. 「待って」で15秒のびる。1人の番の数え直しは45秒まで

RDK X5 があるとき:

- ロボは番の子を向く
- 番ではない子の「口の動き」と「声」が両方そろって続いたときだけ、割り込みとして「静粛に！」。1回目は注意だけ、2回目からは番の子に10点。はっきりしないときは注意しない
- ふたりとも口が止まっているときの物音では、数え直さない
- 進行の合図（`hint` `hurry` `order` `pass` `round` `verdict` `dance`）を ROS の `/court/judge_cue`（`std_msgs/String`）に1回ずつ流す。椅子の動きはこれを受けて作る。それまでは今のスタックちゃんの顔（笑顔・びっくり）で見える

「ひとりで挑戦」は、どれを選んでも今までと同じです。

## 使い方（Mac）

1. OpenAI の API キーを、自分だけが読めるファイルに入れる。チャットやリポジトリには貼らない。実行するとキーの入力待ちになる（画面には出ない）。

   ```sh
   mkdir -p ~/.config/ouchi-court && (umask 077; read -rs K && printf %s "$K" > ~/.config/ouchi-court/openai-api-key)
   ```

2. `Play.command` か `bash rdk/play.sh` で起動する。前から起動していたら、一度終了してから。
3. タイトルの「ふたりで対戦の声」で選んで始める。`?voice=gpt`、`?voice=gemini-wait`、`?voice=gemini` でも選べる。

RDK X5 とスタックちゃんは、今までどおり `rdk/start.sh` で使えます（合図を使うには、RDK 側の `rdk/court_eyes.py` もこの版にする）。本体の書き込みは要りません。カメラの映像は OpenAI に送りません。送るのはマイクの声、進行の文章、証拠品ボタンで撮った写真です。

画面を使わないロボット版は `rdk/README.md` の「ロボット版（画面なし）」を参照。

## 比べ方

大人が、3つの声で同じことをする。

1. 文の途中で5秒黙ってから続ける → 途中で返事をされた回数
2. 「えっと」で止まって5秒待つ → 相手に番が移った回数
3. 「言い直します」と言って話し直す → 最初から聞いてくれたか
4. 話し終えてから、返事が始まるまでの秒数

## 注意

- 料金は、つないでいる分数で決まる。5分だれも話さないと自動で閉じる。
- 13歳未満の個人データを OpenAI の API で扱うには、先にゼロデータ保持（ZDR）の設定が必要。https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance
- 公開中の Worker で使うには、`OPENAI_API_KEY` と家族の合言葉（`LOGIN_PASSPHRASE`）の両方が要る。

## テスト

```sh
node --test tests/*.test.mjs
NODE_PATH=<playwright の node_modules> node tests/gpt-live-e2e.cjs
ROBOT=1 NODE_PATH=<playwright の node_modules> node tests/gpt-live-e2e.cjs   # ロボット版
python3 -m unittest tests/test_*.py
```

e2e は偽の OpenAI と偽の RDK X5 を相手にした WebRTC の通しテスト。本物のモデルの待ち方・日本語・道具の選び方は、実際につないで確かめる。
