#!/bin/bash
# Launch the original browser game without starting ROS or opening a serial port.
set -euo pipefail
cd "$(dirname "$0")"
url=http://127.0.0.1:8899/
open_game() {
  open -a "Google Chrome" "$url" || open "$url" || echo "ブラウザで $url を開いてください。"
}
# An existing launcher owns its process. Never close it or open an unrelated site.
serves_game() {
  curl -q -fs --noproxy '*' --max-time 2 "$url$1" | cmp -s - "../public/$2"
}
if serves_game '' index.html && serves_game app.js app.js; then
  echo "起動中のおうち裁判を開きます。 $url"
  echo '実機と連携中の場合は、最初に開いた連携用のタブを使ってください。'
  open_game
  exit 0
fi
command -v node >/dev/null || { echo 'Node.js が必要です'; exit 1; }
ready=$(mktemp -d)
node server.cjs "$ready/ok" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -f "$ready/ok"; rmdir "$ready"' EXIT
for i in {1..60}; do
  if test -f "$ready/ok"; then
    echo "おうち裁判 $url  このターミナルは開いたままにしてください。終了は Control+C"
    open_game
    wait "$pid"
    exit
  fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep .1
done
echo '起動できませんでした。'
exit 1
