# おうち裁判のカメラ連携

Mac で Node.js 22 以降を使用。公開アプリと同じ API に音声セッションの開始や判決などを依頼します。マイク音声はゲームの Gemini Live 接続に送られます。カメラの画像はこの連携では転送せず、既存の RDK 映像配信設定は変更しません。

TROS Humble で /hobot_mono2d_body_detection と /hbmem_img の配信を先に開始してください。カメラは 960×544 を想定しています。SSH の登録済みホスト鍵は ~/Developer/rdk-keys/known_hosts を参照します。

```sh
RDK_HOST=user@board RDK_ALIAS=known-host-name bash rdk/start.sh
```

Chrome が開いたら「ひとりで挑戦」でお題と立場を選びます。ひとり用では挙手は無効です。ふたり用の議論タイムのみ、肩と肘を映し、腕を下げてから顔の横で約1秒挙げると異議ありになります。「ふたりで対戦」は画面左が原告、右が被告。音量と口元の動きで話者を推定します。実機の首は動かしません。

「終了してタイトルへ」は現在のゲームを破棄します。接続を終了するには起動ターミナルで Control+C。次回は git pull --ff-only で更新できます。

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -p test_arms.py
```

呼び名は画面で任意入力し、試合中も修正できます。音声で推測した名前は席に保存しません。BGM は public/bgm、COURT_BGM_DIR（省略時は ~/Developer/ouchi-court/public/bgm）、公開版の順に探します。原曲を再生できないときは内蔵伴奏に切り替えます。
