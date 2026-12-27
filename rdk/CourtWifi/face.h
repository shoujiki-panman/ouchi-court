// 顔の画面（320×240）。本体の機能を使わないので、パソコンでも同じ絵を描いて確かめられる（tests/firmware/run.sh）
// 置き場所を変えるときは、Mac の控え public/robot.js の drawRobotFace も同じにする
#pragma once
#include <stdint.h>
#include "art.h"

// ゲームから届く「いま顔に出すもの」。届かなくなったら、ふつうの目の顔に戻る。side: 0=原告 1=被告 2=ふたり
//   'i' 裁判長タヌキ  't' 話している裁判長  'q' 静粛に  'n' 数字(a) と side(b)
//   's' 点数(a=原告 b=被告)  'r' 罰ゲームのルーレット(a=止まる番号) と side(b)  'w' 勝ち(a=side)
struct Show {
  uint8_t kind = 0;
  uint16_t a = 0, b = 0;
  bool operator!=(const Show& o) const { return kind != o.kind || a != o.a || b != o.b; }
};
inline bool isJudge(uint8_t kind) { return kind == 'i' || kind == 't'; }

static const int PENALTY_COUNT = sizeof(ART_CARD) / sizeof(ART_CARD[0]);

// ルーレット：約3秒でだんだん遅くなり、stop で止まる。t は始まってからのミリ秒
inline int rouletteAt(uint32_t t, int stop, bool* done) {
  const int steps = 24;  // 2周ぶん
  uint32_t at = 0, gap = 45;
  int i = 0;
  while (i < steps && at + gap <= t) {
    at += gap;
    gap = gap * 108 / 100 + 1;
    i++;
  }
  *done = i == steps;
  return (stop + i) % PENALTY_COUNT;
}

template <class G>
void eyes(G& g, int y, int side, uint8_t expression) {
  const int x = g.width() / 2;
  for (int s : {-1, 1}) {
    if (expression == 'S') {
      for (int j = 0; j < 5; j++) {
        g.drawLine(x + s * 58 - 19, y + 4 + j, x + s * 58, y - 12 + j, TFT_WHITE);
        g.drawLine(x + s * 58, y - 12 + j, x + s * 58 + 19, y + 4 + j, TFT_WHITE);
      }
      g.fillCircle(x + s * 78, y + 31, 7, 0xFA98);
      continue;
    }
    g.fillCircle(x + s * 58, y, expression == 'W' ? 34 : 28, TFT_WHITE);
    g.fillCircle(x + s * 58 + side * 11, y, 15, TFT_BLACK);
    g.fillCircle(x + s * 58 + side * 11 + 4, y - 5, 4, TFT_WHITE);
  }
}

template <class G>
void png(G& g, const Art& art, int x, int y, float scale = 1) {
  g.drawPng(art.data, art.size, x, y, 0, 0, 0, 0, scale, scale);
}

// 数字を、cx を中心に並べる
template <class G>
void digits(G& g, const Art* set, int value, int cx, int y, int step, float scale = 1) {
  int n = 1;
  for (int v = value; v >= 10; v /= 10) n++;
  for (int i = n - 1; i >= 0; i--, value /= 10) png(g, set[value % 10], cx - step * n / 2 + step * i, y, scale);
}

// t は、この表示が始まってからのミリ秒。fresh でないときは、動く所（口・ルーレットの札）だけを描く
template <class G>
void drawFace(G& g, const Show& show, int side, uint8_t expression, uint32_t t, bool fresh = true) {
  const int who = show.b < 3 ? show.b : 2;
  if (fresh && show.kind) {
    const Art& back = show.kind == 'n' ? ART_COUNT[who] : show.kind == 's' ? ART_SCORE : show.kind == 'r' ? ART_SPIN[who]
                    : show.kind == 'w' ? ART_WIN[show.a < 3 ? show.a : 2] : show.kind == 'q' ? ART_QUIET : ART_IDLE;
    g.drawJpg(back.data, back.size, 0, 0);
  }
  if (isJudge(show.kind)) {
    png(g, ART_MOUTH[show.kind == 't' && t / 130 % 2 == 0], 132, 174);
  } else if (show.kind == 'n') {
    if (show.a < 10) digits(g, ART_BIG, show.a, 242, 14, 136);
    else digits(g, ART_BIG, show.a, 236, 56, 76, .62f);
  } else if (show.kind == 's') {
    digits(g, ART_SMALL, show.a, 72, 156, 42);
    digits(g, ART_SMALL, show.b, 246, 156, 42);
  } else if (show.kind == 'r') {
    bool done;
    png(g, ART_CARD[rouletteAt(t, show.a % PENALTY_COUNT, &done)], 8, 148);
  }
  if (show.kind) return;
  const int x = g.width() / 2, y = g.height() / 2;
  g.fillScreen(TFT_BLACK);
  eyes(g, y - 13, side, expression);
  if (expression == 'W') {
    g.fillCircle(x, y + 42, 14, TFT_WHITE);
    g.fillCircle(x, y + 42, 9, TFT_BLACK);
  } else {
    g.drawLine(x - 17, y + 27, x, y + 33, TFT_WHITE);
    g.drawLine(x, y + 33, x + 17, y + 27, TFT_WHITE);
  }
}
