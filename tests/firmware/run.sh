#!/bin/bash
# 本体プログラムと顔の画面を、パソコンで確かめる（書き込みはしない）。g++ と OpenSSL が必要。
#   git clone --depth 1 https://github.com/m5stack/M5GFX /tmp/M5GFX
#   M5GFX=/tmp/M5GFX/src bash tests/firmware/run.sh <顔の画像の出力先>
set -euo pipefail
cd "$(dirname "$0")"
: "${M5GFX:?M5GFX の src フォルダを指定してください}"
out=${1:?画像の出力先を指定してください}; build=$out/build; mkdir -p "$build"
flags="-O1 -w -DLGFX_LINUX_FB -I$M5GFX -I."
if [[ ! -f $build/lib.a ]]; then
  for f in $(find "$M5GFX/lgfx/v1" "$M5GFX/lgfx/Fonts" "$M5GFX/lgfx/utility" \( -name '*.cpp' -o -name '*.c' \) | grep -Ev 'platforms/(esp|sdl|arduino)|/panel/|/touch/'); do
    o=$build/$(echo "$f" | tr / _).o
    case $f in *.c) gcc $flags -c "$f" -o "$o";; *) g++ -std=c++17 $flags -c "$f" -o "$o";; esac
  done
  ar rc "$build/lib.a" "$build"/*.o
fi
g++ -std=c++17 $flags face_preview.cpp "$build/lib.a" -lpthread -o "$build/face"
g++ -std=c++17 $flags -x c++ robot.cpp -x none "$build/lib.a" -lcrypto -lpthread -o "$build/robot"
"$build/face" "$out"
cd ../..
COURT_ROBOT=$build/robot python3 -B -m unittest tests/test_firmware.py
