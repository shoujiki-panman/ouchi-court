#pragma once
inline void esp_fill_random(uint8_t* to, size_t n) { for (size_t i = 0; i < n; i++) to[i] = 0x10 * (i + 1); }
