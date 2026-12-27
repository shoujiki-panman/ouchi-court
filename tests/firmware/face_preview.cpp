// スタックちゃんの顔を、公式の描画ライブラリ（M5GFX）でパソコン上に描いて確かめる（使い方は run.sh）
#include <cstdio>
#include <string>
#include <initializer_list>
#include <lgfx/v1/platforms/device.hpp>
#include <lgfx/v1/platforms/common.hpp>
#include <lgfx/v1/LGFXBase.hpp>
#include <lgfx/v1/LGFX_Sprite.hpp>
#include "../../rdk/CourtWifi/face.h"

int main(int argc, char** argv) {
  lgfx::LGFX_Sprite g;
  g.setColorDepth(16);
  if (!g.createSprite(320, 240)) return 1;
  auto save = [&](const char* name, Show show, int side, uint8_t expression, uint32_t t) {
    drawFace(g, show, side, expression, t);
    FILE* f = fopen((std::string(argv[1]) + "/" + name + ".ppm").c_str(), "wb");
    fprintf(f, "P6 320 240 255\n");
    for (int y = 0; y < 240; y++) for (int x = 0; x < 320; x++) {
      auto c = g.readPixelRGB(x, y);
      fputc(c.R8(), f); fputc(c.G8(), f); fputc(c.B8(), f);
    }
    fclose(f);
  };
  save("01-face", {}, 0, 0, 0);
  save("02-talk", {'t'}, -1, 0, 130);
  save("03-count", {'n', 5}, 0, 0, 0);
  save("04-last", {'n', 1}, 0, 0, 0);
  save("05-long", {'n', 15}, 0, 0, 0);
  save("06-score", {'s', 80, 50}, 0, 0, 0);
  save("07-score-max", {'s', 990, 120}, 0, 0, 0);
  save("08-quiet", {'q'}, 1, 0, 0);
  save("09-win", {'w', 0}, 0, 0, 0);
  save("10-draw", {'w', 2}, 0, 0, 0);
  save("11-spin", {'r', 6}, 0, 0, 600);
  save("12-stop", {'r', 6}, 0, 0, 9000);
  for (uint32_t t = 0, last = 99; t < 6000; t += 5) {
    bool done;
    const uint32_t i = rouletteAt(t, 6, &done);
    if (i != last) last = i;
    if (done) { printf("stops %u ms at %u\n", t, i); return i == 6 ? 0 : 2; }
  }
  return 3;
}
