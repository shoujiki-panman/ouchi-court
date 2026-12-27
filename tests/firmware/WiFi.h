#pragma once
enum { WL_CONNECTED = 3, WIFI_STA = 1 };
struct Address { String toString() { return "192.168.1.22"; } };
struct { int status() { return WL_CONNECTED; } void mode(int) {} void persistent(bool) {} void begin(const char*, const char*) {} Address localIP() { return {}; } } WiFi;
