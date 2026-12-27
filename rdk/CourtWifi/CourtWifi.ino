// Optional stationary K151, M5StackChan 1.1.1. Never use on a walking base.
#include <Arduino.h>
#include <M5StackChan.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <Preferences.h>
#include <mbedtls/md.h>
#include <esp_system.h>
#include "face.h"

WiFiUDP udp;
Preferences settings;
bool armed=false,online=false;
int target=0;
uint32_t heartbeat=0,lastPrompt=0;
uint64_t sequence=0;
uint8_t key[8];
String line;
uint8_t expression=0;
uint32_t lastFace=0;
uint64_t faceSequence=0;

Show show;
uint32_t showStart=0,lastShow=0,lastFrame=0;
M5Canvas canvas;
bool buffered=false;

void paint(int side,bool fresh=true){
  auto& lcd=M5StackChan.Display();
  if(armed){
    // Drawn off-screen first, so the roulette and the talking mouth do not flicker.
    if(buffered){
      drawFace(canvas,show,side,expression,millis()-showStart,fresh);
      canvas.pushSprite(&lcd,0,0);
    }else drawFace(lcd,show,side,expression,millis()-showStart,fresh);
    lcd.fillCircle(lcd.width()-9,9,4,TFT_GREEN);
    return;
  }
  drawFace(lcd,Show(),side,0,0);
  lcd.setFont(&fonts::Font0);
  lcd.setTextDatum(textdatum_t::top_left);
  lcd.setTextColor(TFT_WHITE,TFT_BLACK);
  lcd.setTextSize(2);
  lcd.setCursor(10,10);
  if(!online) lcd.print("WiFi setup / connecting");
  else{
    lcd.print(WiFi.localIP().toString());
    lcd.setCursor(10,lcd.height()-30);
    for(auto b:key) lcd.printf("%02X",(unsigned)b);
  }
  lcd.fillCircle(lcd.width()-14,14,6,TFT_YELLOW);
}

void disarm(){
  armed=false;
  expression=0;
  show=Show();
  M5StackChan.Motion.stop();
  M5StackChan.Motion.setTorqueEnabled(false);
  target=0;
  paint(0);
}

bool tagPacket(const uint8_t* msg,size_t length,uint8_t* out){
  auto md=mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  return md && mbedtls_md_hmac(md,key,sizeof key,msg,length,out)==0;
}

void receiveGaze(){
  int n=udp.parsePacket();
  if(!n)return;
  uint8_t data[30],tag[32];
  int got=udp.read(data,sizeof data);
  while(udp.available())udp.read();
  // 9+16 bytes: gaze or expression. 14+16 bytes: what to show on the face.
  if((n!=25 && n!=30) || got!=n || !tagPacket(data,n-16,tag))return;
  uint8_t diff=0;
  for(int i=0;i<16;i++)diff|=data[n-16+i]^tag[i];
  if(diff)return;
  uint64_t seq=0;
  for(int i=0;i<8;i++)seq=(seq<<8)|data[i];
  // Like an expression, a display is tied to the current heartbeat: it cannot move the head or prolong arming.
  if(n==30){
    if(data[8]!='D' || !armed || seq!=sequence || uint32_t(millis()-heartbeat)>250)return;
    Show next;
    next.kind=data[9];
    next.a=data[10]<<8|data[11];
    next.b=data[12]<<8|data[13];
    lastShow=millis();
    if(next!=show){
      // Between listening and talking only the mouth changes.
      bool fresh=!(isJudge(show.kind) && isJudge(next.kind));
      show=next;
      showStart=lastShow;
      paint(target,fresh);
    }
    return;
  }
  // Only the current, recent, authenticated gaze command can carry a face.
  if(data[8]=='S'||data[8]=='W'){
    if(!armed || seq!=sequence || seq==faceSequence || uint32_t(millis()-heartbeat)>250)return;
    faceSequence=seq;
    lastFace=millis();
    if(expression!=data[8]){
      expression=data[8];
      if(!show.kind)paint(target);
    }
    return;
  }
  if(!(data[8]=='L'||data[8]=='R'||data[8]=='C') || seq<=sequence)return;
  sequence=seq;
  heartbeat=millis();
  int side=data[8]=='L'?-1:data[8]=='R'?1:0;
  if(armed && side!=target){
    target=side;
    M5StackChan.Motion.moveX(-side*160,180);
    if(!show.kind)paint(side);
  }
  data[8]=armed?1:0;
  if(!tagPacket(data,9,tag))return;
  memcpy(data+9,tag,16);
  if(udp.beginPacket(udp.remoteIP(),udp.remotePort())){
    udp.write(data,25);
    udp.endPacket();
  }
}

void setup(){
  M5StackChan.begin();
  Serial.begin(115200);
  canvas.setPsram(true);
  canvas.setColorDepth(16);
  buffered=canvas.createSprite(M5StackChan.Display().width(),M5StackChan.Display().height());
  disarm();
  WiFi.mode(WIFI_STA);
  WiFi.persistent(false);
  settings.begin("court",false);
  String ssid=settings.getString("ssid","");
  if(ssid.length())WiFi.begin(ssid.c_str(),settings.getString("pass","").c_str());
}

void loop(){
  M5StackChan.update();
  uint32_t now=millis();
  if(online && WiFi.status()!=WL_CONNECTED){
    online=false;
    sequence=0;
    udp.stop();
    disarm();
  }
  if(armed && uint32_t(now-heartbeat)>1200)disarm();
  if(armed && expression && uint32_t(now-lastFace)>550){
    expression=0;
    if(!show.kind)paint(target);
  }
  if(armed && show.kind && uint32_t(now-lastShow)>650){
    show=Show();
    paint(target);
  }
  // Only these two move by themselves. Everything else is drawn when it changes.
  if(armed && (show.kind=='t' || (show.kind=='r' && uint32_t(now-showStart)<6000)) && uint32_t(now-lastFrame)>60){
    lastFrame=now;
    paint(target,false);
  }
  if(!online && WiFi.status()==WL_CONNECTED && udp.begin(48765)){
    online=true;
    esp_fill_random(key,sizeof key);
    paint(0);
  }
  if(M5StackChan.TouchSensor.wasPressed()){
    if(armed)disarm();
    else if(online && sequence && uint32_t(now-heartbeat)<550){
      armed=true;
      M5StackChan.Motion.setTorqueEnabled(true);
      M5StackChan.Motion.moveX(0,180);
      paint(0);
    }
  }
  if(online)receiveGaze();
  if(!armed && uint32_t(now-lastPrompt)>1000){
    lastPrompt=now;
    Serial.println("COURTWIFI-K151-1");
  }
  for(int i=0;i<128 && Serial.available();i++){
    char c=Serial.read();
    if(c=='\r')continue;
    if(c!='\n'){if(line.length()<128)line+=c;continue;}
    int cut=line.indexOf('\t',4);
    if(!armed && line.startsWith("SET\t") && cut>4 && cut<=36 && line.length()-cut-1<=63){
      settings.putString("ssid",line.substring(4,cut));
      settings.putString("pass",line.substring(cut+1));
      Serial.println("COURTWIFI-SAVED");
      delay(200);
      ESP.restart();
    }
    line="";
  }
  delay(5);
}
