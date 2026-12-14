#!/bin/bash
# Reads flash only. Keep the resulting file outside the repository.
set -eo pipefail
umask 077
base="$HOME/Library/Application Support/HomeCourt"
mkdir -p "$base/backups"
py="$base/tools/bin/python"
if ! test -x "$py"; then
  python3 -m venv "$base/tools"
fi
"$py" -m pip --disable-pip-version-check install -q 'esptool>=5,<6'
port=$("$py" - <<'PY'
from serial.tools.list_ports import comports
import sys
ports=[p.device for p in comports() if (p.vid,p.pid)==(0x303a,0x1001) and p.device.startswith('/dev/cu.')]
if len(ports)!=1:
    sys.exit('Espressif USB が1台だけ接続された状態で実行してください。検出数 '+str(len(ports)))
print(ports[0])
PY
)
dir=$(mktemp -d "$base/backups/StackChan-XXXXXXXX")
cd "$dir"
echo "読み取り中 $port  完了までUSBを抜かないでください"
if ! "$py" -m esptool --chip esp32s3 --port "$port" --baud 460800 read-flash 0 ALL flash.partial; then
  echo '読み取り失敗。エラーを確認してください。ファームは書き換えていません。'
  exit 1
fi
bytes=$(wc -c < flash.partial | tr -d ' ')
if test "$bytes" != 16777216; then
  echo "想定と異なる容量 $bytes bytes。書き込みに進まないでください。"
  exit 1
fi
mv flash.partial flash.bin
shasum -a 256 flash.bin > flash.sha256
shasum -a 256 -c flash.sha256
echo "バックアップ完了 ESP32-S3 / 16 MB"
echo "保存先 $dir"
