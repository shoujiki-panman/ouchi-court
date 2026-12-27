// 本体プログラムをそのまま動かす。標準入力: touch=頭をさわる / state=今の状態
#include "Arduino.h"
#include "../../rdk/CourtWifi/CourtWifi.ino"
int main() {
  setvbuf(stdout, nullptr, _IOLBF, 0);
  setup();
  for (;;) {
    loop();
    pollfd in{0, POLLIN, 0};
    if (poll(&in, 1, 0) <= 0) continue;
    char line[32];
    if (!fgets(line, sizeof line, stdin)) return 0;
    if (!strncmp(line, "touch", 5)) M5StackChan.touched = true;
    else printf("armed=%d kind=%c a=%d b=%d x=%d torque=%d\n", armed, show.kind ? show.kind : '-', show.a, show.b, M5StackChan.Motion.x, M5StackChan.Motion.torque);
  }
}
