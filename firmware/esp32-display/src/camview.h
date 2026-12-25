#pragma once
// Kamerabild im Vollbild (nur RGB-Panel, z. B. Guition 4848).
// Ablauf: Tippen auf eine Kamera-Kachel -> Anfrage "<Präfix>/<ID>/cam" mit der Kachel-Nummer (alle 2 s als Lebenszeichen).
// HomeLite holt das Bild von der Kamera (ffmpeg) und sendet es als "<Präfix>/<ID>/img": "<tid>|<nr>|<JPEG als Base64>".
// Tippen schliesst die Ansicht ("cam" mit 0). Nach 3 Minuten schliesst sie von selbst.
#include <JPEGDEC.h>
#include "mbedtls/base64.h"

#define CAM_MQTT_BUF 45056
static const size_t CAM_MAX = 32768;  // größtes JPEG (nach dem Dekodieren aus Base64)
static uint16_t camTid = 0;
static String camName;
static uint32_t camNextReq = 0, camStart = 0, camFrames = 0;
static uint8_t* camBuf = nullptr;
static JPEGDEC camJpg;

static int camDraw(JPEGDRAW* p) {
  tft.g->draw16bitRGBBitmap(p->x, p->y, p->pPixels, p->iWidth, p->iHeight);
  return 1;
}

static void camOpen(const Tile& t) {
  if (!mqtt.connected()) return;
  camView = true;
  camTid = t.tid;
  camName = t.label;
  camStart = millis();
  camNextReq = 0;
  camFrames = 0;
  tft.fillRect(0, 0, SCR_W, SCR_H, RGB(0, 0, 0));
  tft.uFont(UF_TITLE);
  tft.uText(fitU(camName, SCR_W - 40), 20, 14, C_TXT);
  tft.uFont(UF_LABEL);
  String w = TR("Bild wird geladen ...", "Loading image ...");
  tft.uText(w, (SCR_W - tft.uWidth(w)) / 2, SCR_H / 2 - 8, C_SUB);
  String h = TR("Tippen zum Schliessen", "Tap to close");
  tft.uText(h, (SCR_W - tft.uWidth(h)) / 2, SCR_H - 34, C_SUB);
}

static void camClose() {
  if (!camView) return;
  camView = false;
  if (mqtt.connected()) mqtt.publish(tTopic("cam").c_str(), "0", false);
  drawPage();
}

static void camTick() {
  if (!camView) return;
  uint32_t n = millis();
  lastActivity = n;  // kein Bildschirmschoner waehrend die Kamera laeuft
  if (n >= camNextReq) {
    camNextReq = n + 2000;
    if (mqtt.connected()) mqtt.publish(tTopic("cam").c_str(), String(camTid).c_str(), false);
  }
  if (n - camStart > 180000UL) camClose();
}

static void camFrame(const byte* payload, unsigned int len) {
  if (!camView) return;
  unsigned int a = 0;
  while (a < len && payload[a] != '|') a++;
  if (a >= len) return;
  uint16_t tid = 0;
  for (unsigned int i = 0; i < a; i++) tid = tid * 10 + (payload[i] - '0');
  if (tid != camTid) return;
  unsigned int b = a + 1;
  while (b < len && payload[b] != '|') b++;
  if (b + 1 >= len) return;
  if (!camBuf) {
    camBuf = (uint8_t*)ps_malloc(CAM_MAX);
    if (!camBuf) camBuf = (uint8_t*)malloc(CAM_MAX);
    if (!camBuf) return;
  }
  size_t olen = 0;
  if (mbedtls_base64_decode(camBuf, CAM_MAX, &olen, payload + b + 1, len - b - 1) != 0 || olen < 200) return;
  if (!camJpg.openRAM(camBuf, (int)olen, camDraw)) return;
  int w = camJpg.getWidth(), h = camJpg.getHeight();
  if (w <= SCR_W && h <= SCR_H) {
    camJpg.setPixelType(RGB565_LITTLE_ENDIAN);
    camJpg.decode((SCR_W - w) / 2, (SCR_H - h) / 2, 0);
    camFrames++;
  }
  camJpg.close();
}
