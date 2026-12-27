#pragma once
struct WiFiUDP {
  int fd = -1, size = 0;
  uint8_t box[256];
  sockaddr_in peer{};
  bool begin(int) {
    fd = socket(AF_INET, SOCK_DGRAM, 0);
    sockaddr_in at{};
    at.sin_family = AF_INET;
    at.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    bind(fd, (sockaddr*)&at, sizeof at);
    socklen_t n = sizeof at;
    getsockname(fd, (sockaddr*)&at, &n);
    printf("port %d\n", ntohs(at.sin_port));
    return true;
  }
  void stop() {}
  int parsePacket() { socklen_t n = sizeof peer; size = recvfrom(fd, box, sizeof box, MSG_DONTWAIT, (sockaddr*)&peer, &n); return size = size < 0 ? 0 : size; }
  int read(uint8_t* to, size_t max) { int n = size < (int)max ? size : (int)max; memcpy(to, box, n); size = 0; return n; }
  int read() { return 0; }
  int available() { return 0; }
  int remoteIP() { return 0; }
  int remotePort() { return 0; }
  bool beginPacket(int, int) { return true; }
  void write(const uint8_t* data, size_t n) { sendto(fd, data, n, 0, (sockaddr*)&peer, sizeof peer); }
  void endPacket() {}
};
