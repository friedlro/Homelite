#pragma once
// Moderne Oberfläche für das RGB-Panel (nur PANEL_RGB, z. B. Guition ESP32-4848S040C_I):
// abgerundete Kacheln mit Symbol, glatte Schrift mit Umlauten, Uhr in der Kopfzeile, Seitenpunkte, Wischen zum Blättern.
// Wird von main.cpp nach den Layout-Strukturen eingebunden.

#define UF_TITLE u8g2_font_helvB18_tf
#define UF_CLOCK u8g2_font_helvR18_tf
#define UF_LABEL u8g2_font_helvR14_tf
#define UF_VAL u8g2_font_logisoso24_tf
#define UF_VAL_S u8g2_font_helvB18_tf
#define UF_UNIT u8g2_font_helvR14_tf

static String fitU(const String& s, int maxW) {  // kürzt auf die Breite maxW (aktuelle Schrift) und hängt ".." an
  if (tft.uWidth(s) <= maxW) return s;
  String t = s;
  while (t.length() > 1) {
    int n = t.length() - 1;
    while (n > 0 && (t[n] & 0xC0) == 0x80) n--;  // nicht mitten in einem UTF-8-Zeichen schneiden
    t.remove(n);
    if (tft.uWidth(t + "..") <= maxW) break;
  }
  return t + "..";
}

static int defaultIcon(const Tile& t) {  // Standardsymbol, wenn in HomeLite keines gewählt wurde
  const char* name = "gauge";
  if (t.kind == K_CAMERA) name = "camera";
  else if (t.kind == K_TOGGLE) name = "bulb";
  else if (t.kind == K_STATE) name = "power";
  else if (t.unit == "°C" || t.unit == "C") name = "thermometer";
  else if (t.unit == "%") name = "droplet";
  else if (t.unit == "W" || t.unit == "kW" || t.unit == "kWh" || t.unit == "V" || t.unit == "A") name = "bolt";
  else if (t.unit == "ppm" || t.unit == "km/h" || t.unit == "m/s") name = "wind";
  int i = iconIndex(String(name));
  return i < 0 ? 0 : i;
}

static int hdrMin = -1;

static void drawHeaderModern() {
  tft.fillRect(0, 0, SCR_W, 56, C_BG);
  String title = (layoutOk && nPages > 0) ? pages[curPage].name : String("HomeLite Panel");
  tft.uFont(UF_TITLE);
  tft.uText(fitU(title, SCR_W - 190), 18, 28 - tft.uAsc / 2, C_TXT);
  uint16_t dot = mqtt.connected() ? C_GRN : C_ERR;
  tft.fillRoundAA(SCR_W - 28, 22, 12, 12, 6, dot, C_BG);
  String right = shownStatus;
  struct tm tm;
  hdrMin = -1;
  if (!right.length() && getLocalTime(&tm, 0)) {
    char b[12];
    if (S.h24) snprintf(b, sizeof(b), "%02d:%02d", tm.tm_hour, tm.tm_min);
    else snprintf(b, sizeof(b), "%d:%02d %s", tm.tm_hour % 12 == 0 ? 12 : tm.tm_hour % 12, tm.tm_min, tm.tm_hour < 12 ? "AM" : "PM");
    right = b;
    hdrMin = tm.tm_hour * 60 + tm.tm_min;
  }
  if (right.length()) {
    tft.uFont(UF_CLOCK);
    tft.uText(right, SCR_W - 40, 28 - tft.uAsc / 2, C_SUB, 2);
  }
}

static void headerClockTick() {  // Minutenwechsel -> Uhr in der Kopfzeile aktualisieren
  static uint32_t last = 0;
  if (saverOn || camView || millis() - last < 5000) return;
  last = millis();
  struct tm tm;
  if (!getLocalTime(&tm, 0)) return;
  int m = tm.tm_hour * 60 + tm.tm_min;
  if (m != hdrMin && !shownStatus.length()) drawHeaderModern();
}

static void drawTileModern(Tile& t, int x, int y) {
  bool tog = t.kind == K_TOGGLE, st = t.kind == K_STATE, isVal = t.kind == K_VALUE;
  bool known = t.val != "-", on = t.val == "1";
  bool amber = tog && on;
  uint16_t fill = amber ? C_AMB : C_TILE, fg = amber ? C_ONTXT : C_TXT, sub = amber ? C_ONSUB : C_SUB;
  tft.fillRoundAA(x, y, TILE_W, TILE_H, 16, fill, C_BG);
  uint16_t icoBg = amber ? C_ICO_ON : C_ICO;
  tft.fillRoundAA(x + 12, y + 12, 40, 40, 20, icoBg, fill);
  int ix = t.icon >= 0 ? t.icon : defaultIcon(t);
  uint16_t icc = amber ? C_ONTXT : (st && on ? C_GRN : C_SUB);
  tft.drawMask(x + 18, y + 18, ICON_PX, ICON_PX, ICON_DATA[ix], icc, icoBg);
  if (st && on) tft.fillRoundAA(x + TILE_W - 24, y + 14, 10, 10, 5, C_GRN, fill);

  int base = y + TILE_H - 14;  // Grundlinie des Werts
  tft.uFont(UF_LABEL);
  tft.uText(fitU(t.label, TILE_W - 18), x + 12, base - 34 - tft.uAsc, sub);

  String v, unit;
  if (t.kind == K_CAMERA) v = TR("Live", "Live");
  else if (!isVal) v = !known ? String("-") : (on ? String(TR("An", "On")) : String(TR("Aus", "Off")));
  else { v = t.val; if (known) unit = t.unit; }
  int avail = TILE_W - 20;
  tft.uFont(UF_UNIT);
  int uw = unit.length() ? tft.uWidth(unit) + 4 : 0;
  const uint8_t* vf = UF_VAL;
  tft.uFont(vf);
  if (tft.uWidth(v) + uw > avail) { vf = UF_VAL_S; tft.uFont(vf); }
  if (tft.uWidth(v) + uw > avail) v = fitU(v, avail - uw);
  tft.uText(v, x + 12, base - tft.uAsc, fg);
  if (unit.length()) {
    int w = tft.uWidth(v);
    tft.uFont(UF_UNIT);
    tft.uText(unit, x + 12 + w + 4, base - tft.uAsc, sub);
  }
}

static void drawFooterModern() {
  tft.fillRect(0, FTR_Y, SCR_W, SCR_H - FTR_Y, C_BG);
  if (!layoutOk || nPages < 2) return;
  int total = (nPages - 1) * 22 + 26, x = (SCR_W - total) / 2, y = FTR_Y + (FTR_H - 10) / 2;
  for (int i = 0; i < nPages; i++) {
    bool a = i == curPage;
    int w = a ? 26 : 10;
    tft.fillRoundAA(x, y, w, 10, 5, a ? C_TXT : C_DOT, C_BG);
    x += w + 12;
  }
}

// ---------- Bedienung: Tippen beim Loslassen, Wischen blättert ----------
static void pageStep(int d) {
  if (camView || !layoutOk || nPages < 2) return;
  curPage = (curPage + nPages + d) % nPages;
  drawPage();
}
static bool gDown = false, gSwallow = false;
static int16_t gx0 = 0, gy0 = 0, gx = 0, gy = 0;
static void gestureSwallow() { gSwallow = true; }
static void gestureUpdate(bool down, int16_t x, int16_t y) {
  if (down) {
    if (!gDown) { gDown = true; gx0 = x; gy0 = y; }
    gx = x; gy = y;
    return;
  }
  if (!gDown) return;
  gDown = false;
  bool sw = gSwallow;
  gSwallow = false;
  if (sw) return;  // die Berührung, die den Bildschirmschoner beendet hat
  int dx = gx - gx0, dy = gy - gy0;
  if (abs(dx) > 50 && abs(dx) > abs(dy) * 3 / 2) pageStep(dx < 0 ? 1 : -1);
  else if (abs(dx) < 25 && abs(dy) < 25) handleTap(gx0, gy0);
}
