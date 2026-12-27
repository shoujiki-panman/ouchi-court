# 書記官の声を GPT-Live に切り替える

「ふたりで対戦」の声を、手元の画面で3つから選べます。採点・判決・絵・BGM・スタックちゃんの動きは共通です。公開中の画面は今までどおり Gemini です。

| 選択 | 沈黙の扱い |
| --- | --- |
| Gemini（今まで） | 1.3 秒黙ると番が終わる |
| Gemini（長めに待つ） | 3.5 秒まで待つ。待ち方の決まりと「言い直します」も使う |
| GPT-Live | 秒数では区切らない（`speech_eagerness: "low"`）。待ち方の決まりと「言い直します」も使う |

「ひとりで挑戦」は、どれを選んでも今までと同じです。

## 使い方（Mac）

1. OpenAI の API キーを、自分だけが読めるファイルに入れる。チャットやリポジトリには貼らない。実行するとキーの入力待ちになる（画面には出ない）。

   ```sh
   mkdir -p ~/.config/ouchi-court && (umask 077; read -rs K && printf %s "$K" > ~/.config/ouchi-court/openai-api-key)
   ```

2. `Play.command` か `bash rdk/play.sh` で起動する。前から起動していたら、一度終了してから。
3. タイトルの「ふたりで対戦の声」で選んで始める。`?voice=gpt`、`?voice=gemini-wait`、`?voice=gemini` でも選べる。

RDK X5 とスタックちゃんは、今までどおり `rdk/start.sh` で使えます。本体の書き込みは要りません。カメラの映像は OpenAI に送りません。送るのはマイクの声、進行の文章、証拠品ボタンで撮った写真です。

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
```

e2e は偽の OpenAI を相手にした WebRTC の通しテスト。本物のモデルの待ち方・日本語・道具の選び方は、実際につないで確かめる。
