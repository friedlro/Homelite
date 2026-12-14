#pragma once
// Laufzeit-Einstellungen des Panels (im Flash, Namensraum "cfg"). Änderbar über die Web-Admin-Seite des Displays.
// include/config.h ist optional: Ihre Werte dort dienen nur als Vorgabe, solange noch nichts gespeichert wurde.
#include <Arduino.h>
#include <Preferences.h>
#if __has_include("config.h")
#include "config.h"
#endif

#ifndef WIFI_SSID
#define WIFI_SSID ""
#endif
#ifndef WIFI_PASS
#define WIFI_PASS ""
#endif
#ifndef MQTT_HOST
#define MQTT_HOST ""
#endif
#ifndef MQTT_PORT
#define MQTT_PORT 1883
#endif
#ifndef MQTT_USER
#define MQTT_USER ""
#endif
#ifndef MQTT_PASS
#define MQTT_PASS ""
#endif
#ifndef DISPLAY_ID
#define DISPLAY_ID "display1"
#endif
#ifndef MQTT_PREFIX
#define MQTT_PREFIX "hl"
#endif
#ifndef SAVER_AFTER_S
#define SAVER_AFTER_S 120
#endif
#ifndef NTP_SERVER
#define NTP_SERVER "pool.ntp.org"
#endif
#ifndef TZ_INFO
#define TZ_INFO "CET-1CEST,M3.5.0,M10.5.0/3"
#endif
#ifndef ROTATION
#define ROTATION 1
#endif
#ifndef SAVER_BACKLIGHT
#define SAVER_BACKLIGHT -1
#endif

#define FW_VERSION "1.3.0"
#define AP_NAME "HomeLite-Panel"
static bool apMode = false;  // Einrichtungs-WLAN aktiv

struct Settings {
  // WLAN / Netzwerk
  String ssid, pass;
  bool useStatic = false;
  String ip, gw, mask, dns;
  // HomeLite (MQTT)
  String mqttHost;
  int mqttPort = 1883;
  String mqttUser, mqttPass, displayId, prefix;
  // Anzeige
  int theme = 0;      // 0 dunkel, 1 hell, 2 automatisch (hell zwischen lightFrom und lightTo Uhr)
  int lightFrom = 7, lightTo = 19;
  int bright = 100;   // lokale Helligkeit in %, wird mit dem Wert von HomeLite (Nachtabsenkung) verrechnet
  int borders = 1;    // 0 keine, 1 nur Schalter, 2 alle Kacheln
  int rotation = 1;   // 0..3 (nur SPI-Displays)
  int saverAfter = 120;
  int saverBright = -1;
  // Sprache & Zeit
  int lang = 0;       // 0 Deutsch, 1 Englisch
  String tz, ntp;
  bool h24 = true;
  int dateFmt = 0;    // 0 TT.MM.JJJJ, 1 JJJJ-MM-TT, 2 MM/TT/JJJJ
  // Zugang zur Web-Admin-Seite (Benutzer "admin"); leer = ohne Passwort
  String adminPass;
};

static Settings S;
static Preferences cfgp;

static String cleanId(String s) {
  s.toLowerCase();
  String o;
  for (size_t i = 0; i < s.length() && o.length() < 20; i++) {
    char c = s[i];
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-') o += c;
  }
  return o;
}
static String cleanPrefix(String s) {
  String o;
  for (size_t i = 0; i < s.length() && o.length() < 24; i++) {
    char c = s[i];
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '/') o += c;
  }
  return o;
}

static void settingsLoad() {
  cfgp.begin("cfg", false);
  auto gs = [](const char* k, const char* d) { return cfgp.isKey(k) ? cfgp.getString(k) : String(d); };
  auto gi = [](const char* k, int d) { return cfgp.isKey(k) ? (int)cfgp.getInt(k) : d; };
  S.ssid = gs("ssid", WIFI_SSID);
  S.pass = gs("pass", WIFI_PASS);
  S.useStatic = gi("static", 0) != 0;
  S.ip = gs("ip", ""); S.gw = gs("gw", ""); S.mask = gs("mask", "255.255.255.0"); S.dns = gs("dns", "");
  S.mqttHost = gs("mhost", MQTT_HOST);
  S.mqttPort = gi("mport", MQTT_PORT);
  S.mqttUser = gs("muser", MQTT_USER);
  S.mqttPass = gs("mpass", MQTT_PASS);
  S.displayId = cleanId(gs("did", DISPLAY_ID));
  if (!S.displayId.length()) S.displayId = "display1";
  S.prefix = cleanPrefix(gs("pre", MQTT_PREFIX));
  if (!S.prefix.length()) S.prefix = "hl";
  S.theme = constrain(gi("theme", 0), 0, 2);
  S.lightFrom = constrain(gi("lfrom", 7), 0, 23);
  S.lightTo = constrain(gi("lto", 19), 0, 23);
  S.bright = constrain(gi("bright", 100), 5, 100);
  S.borders = constrain(gi("borders", 1), 0, 2);
  S.rotation = constrain(gi("rot", ROTATION), 0, 3);
  S.saverAfter = constrain(gi("safter", SAVER_AFTER_S), 0, 86400);
  S.saverBright = constrain(gi("sbright", SAVER_BACKLIGHT), -1, 100);
  S.lang = constrain(gi("lang", 0), 0, 1);
  S.tz = gs("tz", TZ_INFO);
  S.ntp = gs("ntp", NTP_SERVER);
  S.h24 = gi("h24", 1) != 0;
  S.dateFmt = constrain(gi("dfmt", 0), 0, 2);
  S.adminPass = gs("apass", "");
}

static void settingsSave() {
  cfgp.putString("ssid", S.ssid); cfgp.putString("pass", S.pass);
  cfgp.putInt("static", S.useStatic ? 1 : 0);
  cfgp.putString("ip", S.ip); cfgp.putString("gw", S.gw); cfgp.putString("mask", S.mask); cfgp.putString("dns", S.dns);
  cfgp.putString("mhost", S.mqttHost); cfgp.putInt("mport", S.mqttPort);
  cfgp.putString("muser", S.mqttUser); cfgp.putString("mpass", S.mqttPass);
  cfgp.putString("did", S.displayId); cfgp.putString("pre", S.prefix);
  cfgp.putInt("theme", S.theme); cfgp.putInt("lfrom", S.lightFrom); cfgp.putInt("lto", S.lightTo);
  cfgp.putInt("bright", S.bright); cfgp.putInt("borders", S.borders); cfgp.putInt("rot", S.rotation);
  cfgp.putInt("safter", S.saverAfter); cfgp.putInt("sbright", S.saverBright);
  cfgp.putInt("lang", S.lang); cfgp.putString("tz", S.tz); cfgp.putString("ntp", S.ntp);
  cfgp.putInt("h24", S.h24 ? 1 : 0); cfgp.putInt("dfmt", S.dateFmt);
  cfgp.putString("apass", S.adminPass);
}
