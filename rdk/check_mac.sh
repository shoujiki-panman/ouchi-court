#!/bin/bash
echo '--- USB ---'
for p in /dev/cu.usbmodem* /dev/cu.usbserial* /dev/cu.wchusbserial*; do
  test -e "$p" && echo "$p"
done
system_profiler SPUSBDataType 2>/dev/null | grep -Ei 'Espressif|CoreS3|StackChan|M5Stack|USB JTAG|CP210|CH34|CH91' || true
echo '--- Arduino ---'
if command -v arduino-cli >/dev/null; then
 arduino-cli version
 arduino-cli core list | grep -Ei 'esp32|m5stack'
 arduino-cli lib list | grep -Ei 'M5StackChan|M5Unified|M5GFX'
fi
for f in "/Applications/Arduino IDE.app" "$HOME/Applications/Arduino IDE.app" "$HOME/Documents/Arduino/libraries/M5StackChan" "$HOME/Library/Arduino15/packages/"*/hardware/esp32/*; do
 test -e "$f" && echo "${f##*/}"
done
echo '確認完了。書き込みなし'
