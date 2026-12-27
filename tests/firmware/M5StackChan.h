#pragma once
struct Lcd : M5Canvas {
  using M5Canvas::print;
  void print(const String& s) { M5Canvas::print(s.c_str()); }
};
struct {
  Lcd lcd;
  bool touched = false;
  struct { int x = 0; bool torque = false; void stop() {} void setTorqueEnabled(bool on) { torque = on; } void moveX(int to, int) { x = to; } } Motion;
  struct { bool* touched; bool wasPressed() { bool was = *touched; *touched = false; return was; } } TouchSensor{&touched};
  void begin() { lcd.setColorDepth(16); lcd.createSprite(320, 240); }
  void update() {}
  Lcd& Display() { return lcd; }
} M5StackChan;
