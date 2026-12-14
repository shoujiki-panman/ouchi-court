#!/bin/bash
# Launch the original browser game without starting ROS or opening a serial port.
set -eu
cd "$(dirname "$0")"
command -v node >/dev/null || { echo 'Node.js が必要です'; exit 1; }
ready=$(mktemp -d)
node server.cjs "$ready/ok" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -f "$ready/ok"; rmdir "$ready"' EXIT
for i in {1..60}; do
  if test -f "$ready/ok"; then
    echo 'おうち裁判 http://127.0.0.1:8899/  終了は Control+C'
    open -a "Google Chrome" http://127.0.0.1:8899/ || open http://127.0.0.1:8899/ || true
    wait "$pid"
    exit
  fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep .1
done
echo '起動できませんでした。'
exit 1
