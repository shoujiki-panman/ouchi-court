// 顔の画面（320×240）。本体の機能を使わないので、パソコンでも同じ絵を描いて確かめられる（tests/face_preview.cpp）
#pragma once
#include <stdint.h>
#include <stdio.h>

// ゲームから届く「いま顔に出すもの」。届かなくなったら、ふつうの顔に戻る
//   'n' 数字(a)  's' 点数(a=原告 b=被告)  'r' 罰ゲームのルーレット(a=止まる番号)
//   'w' 勝ち(a: 0=原告 1=被告 2=引き分け)  'q' 静粛に  't' 話している口  0 ふつうの顔
struct Show {
  uint8_t kind = 0;
  uint16_t a = 0, b = 0;
  bool operator!=(const Show& o) const { return kind != o.kind || a != o.a || b != o.b; }
};

// public/punishments.js と同じ順番（tests/robot-face.test.mjs で確かめる）
static const char* const PENALTIES[] = {"変顔", "ゾウのまね", "ほめる", "ロボット", "オペラ", "早口言葉",
                                        "おしりで名前", "ずっと笑顔", "ハグ", "タヌキ", "ポーズ", "なかよし"};
static const int PENALTY_COUNT = sizeof(PENALTIES) / sizeof(PENALTIES[0]);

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
void words(G& g, const char* text, int y, float size, uint16_t color) {
  g.setTextDatum(textdatum_t::middle_center);
  g.setFont(&fonts::lgfxJapanGothicP_40);
  g.setTextSize(size);
  while (g.textWidth(text) > g.width() - 16 && size > .5f) g.setTextSize(size -= .1f);
  g.setTextColor(color);
  for (int bold = 0; bold < 3; bold++) g.drawString(text, g.width() / 2 - 1 + bold, y);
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

// t は、この表示が始まってからのミリ秒
template <class G>
void drawFace(G& g, const Show& show, int side, uint8_t expression, uint32_t t) {
  const int x = g.width() / 2, y = g.height() / 2;
  const uint16_t pink = 0xFA6F, blue = 0x3D9F, gold = 0xFEA6;
  g.fillScreen(show.kind == 'q' ? 0xB8E3 : TFT_BLACK);
  if (show.kind == 'n') {
    char text[6];
    snprintf(text, sizeof text, "%u", (unsigned)show.a);
    g.setFont(&fonts::DejaVu72);
    g.setTextDatum(textdatum_t::middle_center);
    g.setTextSize(2.4f);
    g.setTextColor(show.a <= 3 ? 0xFB2C : TFT_WHITE);
    for (int bold = -4; bold <= 4; bold++) g.drawString(text, x + bold, y + 8);
    return;
  }
  if (show.kind == 's') {
    const uint16_t points[] = {show.a, show.b};
    const char* const who[] = {"原告", "被告"};
    for (int i = 0; i < 2; i++) {
      const int row = 66 + i * 108;
      g.fillRoundRect(8, row - 48, g.width() - 16, 96, 14, i ? blue : pink);
      g.setFont(&fonts::lgfxJapanGothicP_40);
      g.setTextSize(1);
      g.setTextColor(TFT_WHITE);
      g.setTextDatum(textdatum_t::middle_left);
      for (int bold = 0; bold < 3; bold++) g.drawString(who[i], 26 + bold, row);
      char text[6];
      snprintf(text, sizeof text, "%u", (unsigned)points[i]);
      g.setFont(&fonts::DejaVu72);
      g.setTextSize(1);
      g.setTextDatum(textdatum_t::middle_right);
      for (int bold = 0; bold < 5; bold++) g.drawString(text, g.width() - 28 + bold, row + 4);
    }
    return;
  }
  if (show.kind == 'r') {
    bool done;
    const int i = rouletteAt(t, show.a % PENALTY_COUNT, &done);
    words(g, "罰ゲーム", 42, 1, gold);
    g.fillRoundRect(8, 78, g.width() - 16, 112, 16, done ? gold : (uint16_t)0x2104);
    words(g, PENALTIES[i], 134, 2, done ? TFT_BLACK : TFT_WHITE);
    return;
  }
  if (show.kind == 'w') {
    eyes(g, 62, 0, 'S');
    words(g, show.a == 0 ? "原告の勝ち！" : show.a == 1 ? "被告の勝ち！" : "引き分け！", 168, 1.4f, show.a == 0 ? pink : show.a == 1 ? blue : gold);
    return;
  }
  if (show.kind == 'q') {
    eyes(g, 74, side, 'W');
    words(g, "静粛に！", 176, 1.8f, TFT_WHITE);
    return;
  }
  eyes(g, y - 13, side, expression);
  if (show.kind == 't') {
    // 話している間は、口をぱくぱくさせる
    g.fillEllipse(x, y + 38, 17, t / 130 % 2 ? 13 : 4, TFT_WHITE);
  } else if (expression == 'W') {
    g.fillCircle(x, y + 42, 14, TFT_WHITE);
    g.fillCircle(x, y + 42, 9, TFT_BLACK);
  } else {
    g.drawLine(x - 17, y + 27, x, y + 33, TFT_WHITE);
    g.drawLine(x, y + 33, x + 17, y + 27, TFT_WHITE);
  }
}
