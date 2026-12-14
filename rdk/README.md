# おうち裁判のカメラ連携

Mac で Node.js 22 以降を使用。公開アプリと同じ API に音声セッションの開始や判決などを依頼します。マイク音声はゲームの Gemini Live 接続に送られます。カメラの画像はこの連携では転送せず、既存の RDK 映像配信設定は変更しません。

TROS Humble で /hobot_mono2d_body_detection と /hbmem_img の配信を先に開始してください。カメラは 960×544 を想定しています。SSH の登録済みホスト鍵は ~/Developer/rdk-keys/known_hosts を参照します。

```sh
RDK_HOST=user@board RDK_ALIAS=known-host-name bash rdk/start.sh
```

Chrome が開いたら「ひとりで挑戦」でお題と立場を選びます。ひとり用では挙手は無効です。ふたり用の議論タイムのみ、肩と肘を映し、腕を下げてから顔の横で約1秒挙げると異議ありになります。「ふたりで対戦」は画面左が原告、右が被告。音量と口元の動きで話者を推定します。既定では画面のみで動作します。

「終了してタイトルへ」は現在のゲームを破棄します。接続を終了するには起動ターミナルで Control+C。次回は git pull --ff-only で更新できます。

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -p test_arms.py
```

呼び名は画面で任意入力し、試合中も修正できます。音声で推測した名前は席に保存しません。BGM は public/bgm、COURT_BGM_DIR（省略時は ~/Developer/ouchi-court/public/bgm）、公開版の順に探します。原曲を再生できないときは内蔵伴奏に切り替えます。

## CourtGaze 書き込み済みの据え置き機

首の周囲を空け、歩行台では使用しません。カメラはつないだまま、スタックちゃんを外して起動します。

```sh
RDK_COURTGAZE=pair RDK_HOST=user@board RDK_ALIAS=known-host-name bash rdk/start.sh
```

案内が出たら45秒以内にスタックちゃんだけをデータ対応USBでRDKに接続します。新しく増えたシリアルポートを使うため、この間に他のUSB機器を接続しないでください。既知のポートなら pair の代わりに /dev/ttyACM0 等を明示できます。開廷後「USB送信」を確認して頭にタッチし、緑の印を確認します。再タッチで解除。USB送信は書き込み状態で、本体からの応答確認はありません。

最初は正面で口を閉じてください。両方の口角が外側に上がる変化が3フレーム続くと、静かなときに視線が向きます。発言中は声と口の動きを優先します。左右の席を固定し、追跡IDの矛盾が出たら着席を確かめて左下を押してください。IDが使えないときは席の推定のみです。個人認証や感情による採点は行いません。

## CourtWifi 試験版（K151 専用）

1. Mac につないで `bash rdk/check_mac.sh` で環境を確認します。これは読み取りのみです。USBポートだけでは型番は確定しません。Core2 は対象外です。
2. K151 と確認でき、現行ファームの復元方法を確保した場合に限り、Arduino IDE で M5StackChan 1.1.1 と依存ライブラリ、CoreS3 用の設定、USB CDC 有効で rdk/CourtWifi/CourtWifi.ino をビルドしてください。書き込むと今のアプリが置き換わります。動作は未検証です。歩行台に載せず首の周囲を空けてください。
3. シリアルモニターを閉じ、USB接続したまま `python3 rdk/setup_wifi.py` を実行します。Mac で同一LANの2.4GHz SSIDとパスワードを入力します。パスワードはUSB経由で本体の設定領域に保存されます。設定し直すときも同じコマンドを使います。
4. ロボット画面に IP と16桁のコードが表示されたら、Mac で次を実行します。IP・コードを入力してから RDK にログインします。再起動や Wi-Fi 再接続でコードが変わった場合は起動し直します。コードは公開しないでください。

```sh
RDK_COURTGAZE=wifi RDK_HOST=user@board RDK_ALIAS=known-host-name bash rdk/start.sh
```

開廷後「Wi-Fi接続・頭にタッチ」が出てから頭をタッチして有効化します。再タッチか約1.2秒の受信断で解除します。RDKから本体へUDP 48765が届く信頼できるLANで使用してください。署名付きの方向指示と応答だけを送受信します。顔情報を受信できないときは、ふたり対戦の議論中に有効な挙手があった側を短く向きます。
