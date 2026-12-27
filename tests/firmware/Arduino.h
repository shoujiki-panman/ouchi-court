// CourtWifi.ino をパソコンで動かすための代用品。本物の部品（モーター・Wi-Fi）はない
#pragma once
#include <arpa/inet.h>
#include <fcntl.h>
#include <openssl/hmac.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <initializer_list>
#include <string>
#include <thread>
#include <lgfx/v1/platforms/device.hpp>
#include <lgfx/v1/platforms/common.hpp>
#include <lgfx/v1/LGFXBase.hpp>
#include <lgfx/v1/LGFX_Sprite.hpp>
using M5Canvas = lgfx::LGFX_Sprite;
struct String : std::string {
  using std::string::string;
  String(const std::string& s) : std::string(s) {}
  int indexOf(char c, int from) { auto i = find(c, from); return i == npos ? -1 : (int)i; }
  bool startsWith(const char* s) { return rfind(s, 0) == 0; }
  String substring(int a, int b = -1) { return b < 0 ? substr(a) : substr(a, b - a); }
};
inline uint32_t millis() {
  static auto start = std::chrono::steady_clock::now();
  return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count();
}
inline void delay(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
struct { void begin(int) {} void println(const char*) {} int available() { return 0; } int read() { return -1; } } Serial;
struct { void restart() {} } ESP;
