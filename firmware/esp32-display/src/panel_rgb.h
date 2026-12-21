#pragma once
// Treiber für RGB-Panels mit ST7701 (z. B. Guition ESP32-4848S040C_I, 4.0" 480x480, ESP32-S3) und GT911-Touch.
// Stellt die wenigen TFT_eSPI-Aufrufe bereit, die main.cpp benutzt (tft.drawString, fillRoundRect, ...),
// damit die Zeichen- und Protokollteile unverändert für alle Displays gelten. Zeichnet mit "GFX Library for Arduino".
#include <Arduino.h>
#include <Wire.h>
#include <Arduino_GFX_Library.h>
#include <clib/u8g2.h>  // nur für die Schriftdaten (u8g2_font_*), Umlaute inklusive

#ifndef PANEL_W
#define PANEL_W 480
#endif
#ifndef PANEL_H
#define PANEL_H 480
#endif

// Farben und Textanker wie in TFT_eSPI
#define TFT_BLACK 0x0000
#define TFT_WHITE 0xFFFF
#define TFT_MAGENTA 0xF81F
enum { TL_DATUM = 0, TC_DATUM = 1, TR_DATUM = 2, ML_DATUM = 3, MC_DATUM = 4, MR_DATUM = 5, BL_DATUM = 6, BC_DATUM = 7, BR_DATUM = 8 };

// Schriftnummern wie in TFT_eSPI (2 = klein, 4 = mittel, 7 = große Ziffern) auf Größen der eingebauten 5x7-Schrift abgebildet
#ifndef FONT_SCALE_2
#define FONT_SCALE_2 2
#endif
#ifndef FONT_SCALE_4
#define FONT_SCALE_4 3
#endif
#ifndef FONT_SCALE_7
#define FONT_SCALE_7 7
#endif
static inline int fontSize(int font) { return font >= 7 ? FONT_SCALE_7 : font >= 4 ? FONT_SCALE_4 : FONT_SCALE_2; }

#ifndef RGB_PCLK_HZ
#define RGB_PCLK_HZ 12000000
#endif

class RgbTft {
 public:
  Arduino_GFX* g = nullptr;
  uint16_t fg = TFT_WHITE, bg = TFT_BLACK;
  uint8_t datum = TL_DATUM;

  void init() {
    // 3-Draht-SPI (nur zum Konfigurieren des ST7701-Controllers beim Start): CS=39, SCK=48, MOSI=47
    Arduino_DataBus* bus = new Arduino_SWSPI(GFX_NOT_DEFINED, 39, 48, 47, GFX_NOT_DEFINED);
    Arduino_ESP32RGBPanel* rgb = new Arduino_ESP32RGBPanel(
        18 /* DE */, 17 /* VSYNC */, 16 /* HSYNC */, 21 /* PCLK */,
        4, 5, 6, 7, 15 /* B0..B4 */,
        8, 20, 3, 46, 9, 10 /* G0..G5 */,
        11, 12, 13, 14, 0 /* R0..R4 */,
        1 /* hsync_polarity */, 10 /* front porch */, 8 /* pulse width */, 50 /* back porch */,
        1 /* vsync_polarity */, 10 /* front porch */, 8 /* pulse width */, 20 /* back porch */,
        1 /* pclk_active_neg */, RGB_PCLK_HZ);
    g = new Arduino_RGB_Display(PANEL_W, PANEL_H, rgb, 0 /* Drehung */, true /* Auto-Flush */, bus, GFX_NOT_DEFINED /* RST */,
                                st7701_type1_init_operations, sizeof(st7701_type1_init_operations));
    g->begin();
    g->fillScreen(TFT_BLACK);
  }
  void setRotation(int) {}  // quadratisches Panel: keine Drehung nötig (Touch-Achsen siehe TOUCH_*-Flags)
  int width() { return PANEL_W; }
  int height() { return PANEL_H; }
  void fillScreen(uint16_t c) { g->fillScreen(c); }
  void setTextDatum(uint8_t d) { datum = d; }
  void setTextColor(uint16_t f, uint16_t b = TFT_BLACK) { fg = f; bg = b; }
  int textWidth(const String& t, int font) { return (int)t.length() * 6 * fontSize(font); }
  void drawString(const String& t, int x, int y, int font) { text(g, t, x, y, font, fg, bg, datum); }
  void drawLine(int x0, int y0, int x1, int y1, uint16_t c) { g->drawLine(x0, y0, x1, y1, c); }
  void drawRoundRect(int x, int y, int w, int h, int r, uint16_t c) { g->drawRoundRect(x, y, w, h, r, c); }
  void fillRoundRect(int x, int y, int w, int h, int r, uint16_t c) { g->fillRoundRect(x, y, w, h, r, c); }
  void fillRect(int x, int y, int w, int h, uint16_t c) { g->fillRect(x, y, w, h, c); }
  void fillCircle(int x, int y, int r, uint16_t c) { g->fillCircle(x, y, r, c); }

  // ---- Moderne Darstellung: glatte U8g2-Schriften (mit Umlauten), geglättete Rundungen, Symbole ----
  static uint16_t mix(uint16_t a, uint16_t b, int t) {  // a -> b, t = 0..255 (RGB565)
    int ra = a >> 11, ga = (a >> 5) & 63, ba = a & 31, rb = b >> 11, gb = (b >> 5) & 63, bb = b & 31;
    return (uint16_t)((((ra * (255 - t) + rb * t) / 255) << 11) | (((ga * (255 - t) + gb * t) / 255) << 5) | ((ba * (255 - t) + bb * t) / 255));
  }
  int uAsc = 0;  // Höhe über der Grundlinie der aktuellen Schrift
  static void uFontOn(Arduino_GFX* d, const uint8_t* f, int& asc) {
    d->setFont(f);
    d->setTextSize(1);
    d->setUTF8Print(true);
    int16_t x1, y1; uint16_t w, h;
    d->getTextBounds("Ag0", 0, 0, &x1, &y1, &w, &h);
    asc = -y1;
  }
  static int uWidthOn(Arduino_GFX* d, const String& t) { int16_t x1, y1; uint16_t w, h; d->getTextBounds(t.c_str(), 0, 0, &x1, &y1, &w, &h); return w; }
  // Text mit Oberkante bei y; ax: 0 links, 1 Mitte, 2 rechts (nur horizontal)
  static void uTextOn(Arduino_GFX* d, const String& t, int x, int y, uint16_t c, int ax, int asc) {
    int w = uWidthOn(d, t);
    int px = ax == 1 ? x - w / 2 : ax == 2 ? x - w : x;
    d->setTextColor(c);
    d->setCursor(px, y + asc);
    d->print(t);
  }
  void uFont(const uint8_t* f) { uFontOn(g, f, uAsc); }
  int uWidth(const String& t) { return uWidthOn(g, t); }
  void uText(const String& t, int x, int y, uint16_t c, int ax = 0) { uTextOn(g, t, x, y, c, ax, uAsc); }
  // Fläche mit geglätteten Rundungen (r <= min(w,h)/2); bgc = Farbe dahinter (für das Mischen der Randpixel)
  void fillRoundAA(int x, int y, int w, int h, int r, uint16_t c, uint16_t bgc) {
    if (r > w / 2) r = w / 2;
    if (r > h / 2) r = h / 2;
    if (r <= 1) { g->fillRect(x, y, w, h, c); return; }
    if (w - 2 * r > 0) g->fillRect(x + r, y, w - 2 * r, h, c);
    if (h - 2 * r > 0) { g->fillRect(x, y + r, r, h - 2 * r, c); g->fillRect(x + w - r, y + r, r, h - 2 * r, c); }
    if (r > 40) return;
    uint16_t buf[40 * 40];
    for (int q = 0; q < 4; q++) {  // 0 oben links, 1 oben rechts, 2 unten links, 3 unten rechts
      for (int j = 0; j < r; j++) for (int i = 0; i < r; i++) {
        float dx = (q & 1) ? (i + 0.5f) : (r - i - 0.5f), dy = (q & 2) ? (j + 0.5f) : (r - j - 0.5f);
        float d = sqrtf(dx * dx + dy * dy), cov = (float)r - d + 0.5f;
        cov = cov < 0 ? 0 : cov > 1 ? 1 : cov;
        buf[j * r + i] = mix(bgc, c, (int)(cov * 255));
      }
      g->draw16bitRGBBitmap(x + ((q & 1) ? w - r : 0), y + ((q & 2) ? h - r : 0), buf, r, r);
    }
  }
  // 8-Bit-Transparenzmaske (PROGMEM) in Farbe fg über bgc zeichnen
  void drawMask(int x, int y, int w, int h, const uint8_t* mask, uint16_t fgc, uint16_t bgc) {
    uint16_t buf[32 * 32];
    for (int i = 0; i < w * h && i < 32 * 32; i++) buf[i] = mix(bgc, fgc, pgm_read_byte(mask + i));
    g->draw16bitRGBBitmap(x, y, buf, w, h);
  }

  // Text mit Anker (wie TFT_eSPI-drawString) auf einer beliebigen Zeichenfläche
  static void text(Arduino_GFX* d, const String& t, int x, int y, int font, uint16_t f, uint16_t b, uint8_t dat) {
    int s = fontSize(font), w = (int)t.length() * 6 * s - s, h = 7 * s;  // 5x7-Schrift, 1 Spalte Abstand
    int px = x, py = y;
    switch (dat % 3) { case 1: px = x - w / 2; break; case 2: px = x - w; break; default: break; }
    switch (dat / 3) { case 1: py = y - h / 2; break; case 2: py = y - h; break; default: break; }
    d->setFont((const GFXfont*)nullptr);  // eingebaute 5x7-Schrift (die glatten Schriften der modernen Oberfläche abschalten)
    d->setUTF8Print(false);
    d->setTextSize(s);
    d->setTextColor(f, b);
    d->setCursor(px, py);
    d->print(t);
  }
};

// Ersatz für TFT_eSprite: Zeichenfläche im Speicher (PSRAM), pushSprite kopiert sie auf den Bildschirm
class RgbSprite {
 public:
  RgbSprite(RgbTft* t) : tft(t) {}
  bool createSprite(int w, int h) {
    deleteSprite();
    cv = new Arduino_Canvas(w, h, nullptr);
    if (!cv->begin(GFX_SKIP_OUTPUT_BEGIN)) { delete cv; cv = nullptr; return false; }
    W = w; H = h;
    return true;
  }
  void deleteSprite() { if (cv) { delete cv; cv = nullptr; } }
  void fillSprite(uint16_t c) { if (cv) cv->fillScreen(c); }
  void setTextDatum(uint8_t d) { datum = d; }
  void setTextColor(uint16_t f, uint16_t b = TFT_BLACK) { fg = f; bg = b; }
  void drawString(const String& t, int x, int y, int font) { if (cv) RgbTft::text(cv, t, x, y, font, fg, bg, datum); }
  int uAsc = 0;
  void uFont(const uint8_t* f) { if (cv) RgbTft::uFontOn(cv, f, uAsc); }
  void uText(const String& t, int x, int y, uint16_t c, int ax = 0) { if (cv) RgbTft::uTextOn(cv, t, x, y, c, ax, uAsc); }
  void pushSprite(int x, int y) { if (cv) tft->g->draw16bitRGBBitmap(x, y, cv->getFramebuffer(), W, H); }

 private:
  RgbTft* tft;
  Arduino_Canvas* cv = nullptr;
  int W = 0, H = 0;
  uint16_t fg = TFT_WHITE, bg = TFT_BLACK;
  uint8_t datum = TL_DATUM;
};
#define TFT_eSPI RgbTft
#define TFT_eSprite RgbSprite

// ---------- Touch: GT911 (I²C) ----------
#ifndef TOUCH_SDA
#define TOUCH_SDA 19
#endif
#ifndef TOUCH_SCL
#define TOUCH_SCL 45
#endif
static uint8_t gt911Addr = 0;

static bool gtRead(uint16_t reg, uint8_t* buf, uint8_t n) {
  Wire.beginTransmission(gt911Addr);
  Wire.write(reg >> 8); Wire.write(reg & 0xFF);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)gt911Addr, (int)n) != n) return false;
  for (uint8_t i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}
static void gtClear() {
  Wire.beginTransmission(gt911Addr);
  Wire.write(0x81); Wire.write(0x4E); Wire.write(0);
  Wire.endTransmission();
}
static bool gt911Begin() {
  Wire.begin(TOUCH_SDA, TOUCH_SCL, 400000);
  const uint8_t addrs[2] = {0x5D, 0x14};
  for (uint8_t a : addrs) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) { gt911Addr = a; return true; }
  }
  return false;
}
// Liefert true, solange der Finger aufliegt (Koordinaten in Bildschirmpixeln)
static bool gt911Read(int16_t& x, int16_t& y) {
  static bool down = false;
  static uint32_t lastData = 0;
  static int16_t lx = 0, ly = 0;
  if (!gt911Addr) return false;
  uint8_t st = 0;
  if (gtRead(0x814E, &st, 1) && (st & 0x80)) {
    uint8_t n = st & 0x0F;
    if (n > 0) {
      uint8_t p[4];
      if (gtRead(0x8150, p, 4)) {
        int px = p[0] | (p[1] << 8), py = p[2] | (p[3] << 8);
#ifdef TOUCH_SWAP_XY
        int t = px; px = py; py = t;
#endif
#ifdef TOUCH_FLIP_X
        px = PANEL_W - 1 - px;
#endif
#ifdef TOUCH_FLIP_Y
        py = PANEL_H - 1 - py;
#endif
        lx = constrain(px, 0, PANEL_W - 1); ly = constrain(py, 0, PANEL_H - 1);
        down = true; lastData = millis();
      }
    } else down = false;
    gtClear();
  } else if (down && millis() - lastData > 150) down = false;  // keine neuen Daten: Finger weg
  if (down) { x = lx; y = ly; }
  return down;
}
