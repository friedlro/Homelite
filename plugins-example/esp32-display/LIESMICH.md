# ESP32-Display (Plugin)

Schnittstelle für einen **ESP32 mit Display** (z. B. Waveshare LCD): Du stellst in HomeLite Seiten und Kacheln zusammen, der ESP32 zeichnet sie. HomeLite sendet **nur Änderungen** – der ESP32 braucht weder JSON noch HTTP noch Geräte-Wissen.

Das Plugin beschreibt das Protokoll, das die Firmware sprechen muss. Eine fertige Firmware für **ESP32 mit gängigen SPI-Displays** (Waveshare 3.5" RPi LCD, ILI9341, ILI9486, ILI9488, ST7796, ST7789, CYD) und für das **Guition ESP32-4848S040C_I** (4" kapazitiv, 480×480; PlatformIO) liegt im eigenen Repository-Ordner [`firmware/esp32-display`](../../firmware/esp32-display/README.md). Das Plugin ist mit einem simulierten ESP32 getestet; die Firmware kompiliert in allen Umgebungen, ist aber noch nicht auf echter Hardware getestet.

## Einrichtung
0. **MQTT-Broker:** *Einstellungen → Erweiterungen → Eingebauter MQTT-Broker* einschalten und einen Benutzer für das Display anlegen (anonyme Verbindungen sind dort standardmäßig verboten; kein TLS, nur im Heimnetz oder über ein VPN). Mit einem externen Broker funktioniert es ebenso, solange HomeLite und ESP32 denselben nutzen.
1. Plugin installieren und aktivieren, Seite **Displays** → *Display hinzufügen*.
2. **Display-ID** vergeben (Buchstaben/Ziffern, z. B. `flur`) – dieselbe ID steht in der Firmware.
3. Seiten (max. 8) und Kacheln (max. 12 je Seite) anlegen: Gerät, Beschriftung, Art (*Wert*, *Schalter*, *Zustand*), Einheit, Nachkommastellen, Mindeständerung **Δ**.
4. Optional Nachtabsenkung (Helligkeit zwischen zwei Uhrzeiten).

Der ESP32 nutzt denselben MQTT-Broker wie HomeLite. Themenpräfix: Plugin-Einstellung (Standard `hl`).

## Protokoll (Text, alle Themen `<Präfix>/<ID>/…`)
**ESP32 → HomeLite**
| Thema | Inhalt |
|---|---|
| `status` | `online` (beim Verbinden, retained) / `offline` (Last Will, retained) |
| `hello` | Layout-Hash, den der ESP32 gespeichert hat (leer, wenn keiner). Beim Start senden. |
| `tap` | Kachel-Nummer (`tid`), die angetippt wurde. HomeLite schaltet bei Art *Schalter* das Gerät um. |

**HomeLite → ESP32**
| Thema | Inhalt |
|---|---|
| `layout/<n>` | Seite *n* (`n` ab 0). Nur wenn der Hash im `hello` nicht passt oder das Layout geändert wurde. Seite 0 beginnt mit `H|<Hash>|<Seitenzahl>`, dann `P|<n>|<Seitenname>` und je Kachel `T|<tid>|<Art>|<Beschriftung>|<Einheit>|<Symbol>` (das Symbol ist optional und leer, wenn keines gewählt ist; ältere Firmware ignoriert das letzte Feld). Hash speichern (Flash/NVS) und beim nächsten `hello` mitsenden. |
| `v` | Werte, eine Zeile je Änderung: `<tid>=<Wert>`. Zahlen fertig formatiert, Schalter/Zustand `1`/`0`, unbekannt `-`. Eine Nachricht ist höchstens ca. 480 Byte. |
| `cfg` | `b=<Helligkeit 0–100>` (retained), nur beim Wechsel (Nachtabsenkung). |

**Ablauf:** ESP32 verbindet → `status online` → `hello <Hash>` → HomeLite sendet (falls nötig) `layout/*`, dann einmal alle `v`-Werte und `cfg` → danach nur noch geänderte `v`-Zeilen. Pro Kachel nur neu zeichnen, wenn ihre Zeile eintrifft.

## Einsparung
- Unveränderte Werte und Änderungen unter **Δ** werden nicht gesendet.
- Mehrere Änderungen innerhalb von 500 ms (einstellbar) werden zu einer Nachricht gebündelt.
- Layout wird nur übertragen, wenn sich der Hash geändert hat.
- Die Seite zeigt je Display gesendete Nachrichten, Bytes und übersprungene Änderungen.

## Hinweise für die Firmware
- PubSubClient: Puffer vergrößern (`setBufferSize(1024)`), sonst gehen längere Nachrichten verloren.
- Last Will auf `<Präfix>/<ID>/status` mit `offline` (retained) setzen.
- Beim Wiederverbinden erneut `hello` senden, damit der aktuelle Stand kommt.

## Firmware (Repository-Ordner `firmware/esp32-display`)
Fertiges PlatformIO-Projekt für einen ESP32 mit SPI-Display und resistivem Touch (XPT2046). Eine Umgebung je Controller: `waveshare35` (Standard), `ili9341`, `cyd`, `ili9488`, `ili9486`, `st7796`, `st7789`, `guition4848` (Guition ESP32-4848S040C_I, kapazitiver Touch, ohne Kalibrierung). Auswahl beim Bauen mit `pio run -e <Umgebung> -t upload`. Verdrahtung, Konfiguration und Flashen: [firmware/esp32-display/README.md](../../firmware/esp32-display/README.md). Die Firmware gehört nicht zum Plugin und wird bei Plugin-Installation oder -Update nicht mitgeladen.

- Zeichnet Seiten und Kacheln (Querformat 4 Spalten, Hochformat 3; bis zu 12 Kacheln je Seite, Größe richtet sich nach der Auflösung), Schalter-Kacheln senden beim Tippen die Kachel-Nummer; Blättern mit `<` und `>`.
- Speichert Layout und Hash im Flash. Nach einem Neustart meldet der ESP32 den Hash im `hello`, und HomeLite sendet nur noch die Werte.
- Touch-Kalibrierung beim ersten Start, im Flash gespeichert (je Drehung). Optional ohne Touch mit Taster (`BUTTON_PIN`): blättert und weckt auf.
- **Bildschirmschoner:** Nach `SAVER_AFTER_S` Sekunden ohne Berührung (Standard 120, `0` = aus) schwarzer Bildschirm mit Uhrzeit und Datum, die über den Bildschirm wandern. Berührung weckt auf (die weckende Berührung löst keine Kachel aus). Die Zeit kommt per NTP (`NTP_SERVER`, `TZ_INFO`); dafür braucht der ESP32 Internetzugang.
- Helligkeit: Der `cfg`-Wert `b=` (0–100, Helligkeit/Nachtabsenkung) wird umgesetzt, wenn das Board sein Hintergrundlicht per PWM steuern kann (Build-Flag `TFT_BL`, z. B. CYD); bei fest verdrahtetem Licht (Waveshare, die meisten Module) bleibt er ohne Wirkung. Optional dimmt der Bildschirmschoner das Licht (`SAVER_BACKLIGHT`).
- **Einrichtung und Einstellungen im Browser (Firmware 1.3.0):** Das Display öffnet ohne WLAN-Daten das WLAN `HomeLite-Panel` (Seite `http://192.168.4.1`), später ist die Einstellungsseite unter der IP des Displays erreichbar. Dort stellt man WLAN/feste IP, HomeLite-Server (MQTT), Display-ID und Präfix, Darstellung (hell/dunkel/automatisch), Helligkeit, Kachelrahmen, Bildschirmschoner, Sprache, Zeitzone, Zeit- und Datumsformat und ein Admin-Passwort ein; außerdem Export/Import der Einstellungen, Firmware-Update per Browser und Werkseinstellungen. Display-ID und Präfix müssen mit dem Display in HomeLite und der Plugin-Einstellung übereinstimmen. Für das Guition-Board gibt es zusätzlich einen Browser-Installer (Ordner `firmware/esp32-display/installer`), der ohne PlatformIO flasht.
- **Moderne Oberfläche (nur Guition `guition4848`, Firmware 1.4.0):** Abgerundete Kacheln mit Symbol (45 Symbole zur Auswahl je Kachel in HomeLite; ohne Auswahl ein Standardsymbol je Art/Einheit), glatte Schrift mit Umlauten, Uhr in der Kopfzeile, eingeschaltete Schalter gelb gefüllt, Seitenpunkte unten statt der Pfeiltasten. Blättern durch Wischen oder Antippen der linken/rechten Hälfte der Punktleiste; Tippen löst beim Loslassen aus. Helles und dunkles Design, auch der Bildschirmschoner mit großer Uhr. Die SPI-Displays behalten die bisherige Oberfläche.
- **Kamera-Kacheln (nur Guition, Firmware 1.5.0, Plugin 1.5.0):** Im Plugin unter „Kameras“ eine Kamera mit Name und Adresse anlegen (RTSP-Stream, z. B. Tapo `rtsp://benutzer:passwort@192.168.1.50:554/stream2`, oder eine http(s)-Standbild-Adresse), dann eine Kachel der Art „Kamera (Vollbild)“ anlegen. Tippen auf die Kachel zeigt das Bild im Vollbild (etwa 2 Bilder pro Sekunde), Tippen schließt es, nach 3 Minuten schließt es von selbst. Auf dem Server muss `ffmpeg` installiert sein. Protokoll: Kachel-Art `camera`; Display → HomeLite `<Präfix>/<ID>/cam` mit der Kachel-Nummer (alle 2 s als Lebenszeichen, `0` = geschlossen); HomeLite → Display `<Präfix>/<ID>/img` = `<tid>|<Nr>|<JPEG als Base64>` (höchstens 30 kB JPEG, 480 Pixel breit). Die Adresse samt Passwort bleibt auf dem Server.
- Grenzen: Die Kachel-Arten sind auf *Wert*, *Schalter* und *Zustand* beschränkt (keine Dimmer, Thermostat-Bedienung, Rollos oder Szenen auf dem Display).
- Die eingebauten Schriften haben keine Umlaute; Texte erscheinen als ae/oe/ue/ss.
