#!/bin/bash
set -eo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo 'Node.js が必要です'; exit 1; }
: "${RDK_HOST:?RDK_HOST=user@board を指定してください}"
: "${RDK_ALIAS:?RDK_ALIAS に登録済みのホスト名を指定してください}"
port=${RDK_COURTGAZE:-off}
# カメラ画像の横幅。左右の席は、この半分の位置で分ける（USB カメラを 640×480 で使うなら 640）
width=${RDK_CAMERA_WIDTH:-960}
[[ "$width" =~ ^[0-9]{3,4}$ ]] || { echo "RDK_CAMERA_WIDTH を確認してください"; exit 1; }
if [[ "$port" == wifi ]]; then
 read -rp 'CourtGaze の画面の IP を入力 > ' robot
 read -rsp '画面の英数字16桁を入力（非表示） > ' code
 echo
 [[ "$robot" =~ ^[0-9.]+$ && "$code" =~ ^[a-fA-F0-9]{16}$ ]] || { echo 'IP またはコードを確認してください'; exit 1; }
elif [[ "$port" != off && "$port" != pair && ! "$port" =~ ^/dev/tty(ACM|USB)[0-9]+$ ]]; then
 echo 'CourtGaze の RDK 側の USB ポートを確認してください'
 exit 1
fi
ready=$(mktemp -d)
node server.cjs "$ready/ok" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -f "$ready/ok"; rmdir "$ready"' EXIT
for i in {1..50}; do if test -f "$ready/ok"; then break; fi; sleep .1; done
test -f "$ready/ok" || exit 1
echo 'RDKのパスワードを入力してください。終了は Control+C'
{
 COPYFILE_DISABLE=1 tar -cf - court_eyes.py court_vision.py wifi_gaze.py observe.py | base64 | tr -d '\r\n'
 printf '\n'
 if [[ "$port" == wifi ]]; then printf '%s %s\n' "$robot" "$code"; fi
 while sleep 3; do echo alive; done
} | ssh -T -o ConnectTimeout=7 -o ExitOnForwardFailure=yes -o ServerAliveInterval=6 -o ServerAliveCountMax=3 -o HostKeyAlias="$RDK_ALIAS" -o UserKnownHostsFile="${RDK_KNOWN_HOSTS:-$HOME/Developer/rdk-keys/known_hosts}" -o StrictHostKeyChecking=yes -L 127.0.0.1:8765:127.0.0.1:8765 "$RDK_HOST" "export COURT_GAZE=$port COURT_WIDTH=$width;" 'bash -c "
export ROS_HOME=\$HOME/.ros ROS_LOG_DIR=\$HOME/.ros/log
source /opt/tros/humble/setup.bash || exit 1
set -eo pipefail
d=\$(mktemp -d)
cd \"\$d\"
IFS= read -r payload
printf %s \"\$payload\" | base64 -d | tar -xf -
unset payload
result=0
python3 -Bu observe.py || result=\$?
rm -f court_eyes.py court_vision.py wifi_gaze.py observe.py
cd ..
rmdir \"\$d\"
exit \$result
"' | while IFS= read -r line; do
 case "$line" in
 'Private PC link: http://127.0.0.1:8899/#court-eyes='*) open -a "Google Chrome" "${line#Private PC link: }" || open "${line#Private PC link: }" || echo "$line";;
 *) echo "$line";;
 esac
done
