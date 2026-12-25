# Firmware: ESP32 + SPI-Display (gängige Controller)

Firmware für das Plugin **ESP32-Display**: Sie spricht das MQTT-Textprotokoll des Plugins (siehe
[Plugin-Anleitung](../../plugins-example/esp32-display/LIESMICH.md)), zeichnet die in HomeLite zusammengestellten Seiten und Kacheln auf einem
SPI-Display mit resistivem Touch (XPT2046) und meldet Tippen zurück. Unterstützt werden die gängigen Controller
(siehe Tabelle unten), je Controller gibt es eine PlatformIO-Umgebung.
Der ESP32 braucht kein JSON, kein HTTP, kein HomeLite-Passwort und keinen KI-Zugriff.

> Stand: Alle Umgebungen kompilieren (PlatformIO, ESP32 DevKit). Auf echter Hardware und gegen einen echten Broker ist
> nichts davon **getestet**; Treiber und SPI-Takte stammen aus der TFT_eSPI-Dokumentation. Falls ein Modul Farben
> vertauscht oder invertiert zeigt, siehe "Anpassungen" unten. Rückmeldungen sind willkommen.

## Funktionen
- Seiten (max. 8) mit je bis zu 12 Kacheln (Querformat 4 Spalten, Hochformat 3; Größen aus der Auflösung berechnet); Kachel-Arten *Wert*, *Schalter* (Tippen schaltet), *Zustand*
- Blättern mit `<` und `>`, Statuspunkt oben rechts (grün = MQTT verbunden)
- Layout und Hash im Flash gespeichert: Nach einem Neustart sendet HomeLite nur noch die Werte
- Touch-Kalibrierung beim ersten Start (später über "Kal." unten links), im Flash gespeichert (je Drehung)
- Optional ohne Touch mit Taster (`BUTTON_PIN`); Hintergrundlicht per PWM dimmbar, wenn das Board es zulässt (`TFT_BL`)
- **Bildschirmschoner:** Nach `SAVER_AFTER_S` Sekunden (Standard 120, `0` = aus) ohne Berührung wird der Bildschirm schwarz und
  zeigt Uhrzeit und Datum, die langsam über den ganzen Bildschirm wandern. Berührung weckt auf (löst keine Kachel aus).
  Die Uhrzeit kommt per NTP (Zeitzone `TZ_INFO`, Standard Österreich mit Sommerzeit), der ESP32 braucht dafür Internetzugang.
- Last Will `offline` (retained); beim Wiederverbinden wird `hello` erneut gesendet
- **Kamera-Ansicht beim `guition4848` (Firmware 1.5.0):** Kachel-Art `camera`; Tippen öffnet das Bild im Vollbild (JPEG per MQTT als Base64, Dekodierung mit JPEGDEC), Tippen schließt. MQTT-Puffer 44 kB nur bei diesem Board.
- **Moderne Oberfläche beim `guition4848` (Firmware 1.4.0):** abgerundete Kacheln mit Symbol und glatter Schrift (U8g2-Schriften mit Umlauten), Uhr in der Kopfzeile, eingeschaltete Schalter gelb, Seitenpunkte unten, Blättern durch Wischen, Bildschirmschoner mit großer Uhr. Die Symbole (45 Stück, aus den Tabler-Icons) wählt man je Kachel im Plugin; ohne Auswahl gilt ein Standardsymbol. Die SPI-Umgebungen behalten die bisherige Darstellung.
- **Einrichtung und Einstellungen im Browser (Web-Admin, Firmware 1.3.0):** Alles Wichtige wird zur Laufzeit im Flash gespeichert, `config.h` ist nur noch eine optionale Vorgabe.
  Ohne WLAN-Daten (oder wenn das WLAN nicht erreichbar ist) öffnet das Display das offene WLAN **`HomeLite-Panel`** und leitet jede Webseite auf `http://192.168.4.1` um (Captive Portal).
  Im Heimnetz ist dieselbe Seite unter `http://<IP-des-Displays>/` bzw. `http://panel-<Display-ID>.local/` erreichbar (die IP steht auf dem Display, solange noch kein Layout da ist).
  Einstellbar: WLAN (mit Netzsuche) und feste IP, HomeLite-Server (MQTT-Adresse, Port, Benutzer, Passwort, Display-ID, Präfix), Darstellung hell / dunkel / automatisch nach Uhrzeit,
  Helligkeit (mit Sofortvorschau), Kachelrahmen (keine / nur Schalter / alle), Ausrichtung (nur SPI-Displays), Bildschirmschoner (Zeit und Helligkeit), Sprache (Deutsch / Englisch),
  Zeitzone, Zeitserver, 24-/12-Stunden-Anzeige, Datumsformat, Admin-Passwort (Benutzer `admin`), Export und Import der Einstellungen (ohne Passwörter),
  Firmware-Update per Browser (`…-update.bin`), Neustart, Werkseinstellungen. Passwörter werden nie an den Browser zurückgeschickt.

## Unterstützte Displays (Umgebungen)

Bauen und flashen mit `pio run -e <Umgebung> -t upload`. Ohne `-e` wird `waveshare35` gebaut.

| Umgebung | Display / Board | Auflösung | Treiber (TFT_eSPI) | Touch | Hintergrundlicht |
|---|---|---|---|---|---|
| `waveshare35` | Waveshare 3.5" RPi LCD (A) | 320×480 | `RPI_ILI9486_DRIVER`, 20 MHz | XPT2046 am Display-Bus | fest verdrahtet |
| `ili9341` | 2.2"–3.2" SPI-Module mit ILI9341 | 240×320 | `ILI9341_DRIVER`, 40 MHz | XPT2046 am Display-Bus | meist LED an 3,3 V |
| `cyd` | ESP32-2432S028R ("Cheap Yellow Display") | 240×320 | `ILI9341_2_DRIVER`, HSPI, 55 MHz | XPT2046 am eigenen Bus (`TOUCH_RAW`) | GPIO21, PWM |
| `ili9488` | 3.5" SPI-Module mit ILI9488 (z. B. MSP3520) | 320×480 | `ILI9488_DRIVER`, 27 MHz | XPT2046 am Display-Bus | meist LED an 3,3 V |
| `ili9486` | 3.5" SPI-Module mit ILI9486 (keine Waveshare-RPi-Platine) | 320×480 | `ILI9486_DRIVER`, 27 MHz | XPT2046 am Display-Bus | meist LED an 3,3 V |
| `st7796` | 3.5"/4.0" SPI-Module mit ST7796 | 320×480 | `ST7796_DRIVER`, 40 MHz | XPT2046 am Display-Bus | meist LED an 3,3 V |
| `st7789` | 2.0"/2.4" SPI-Module mit ST7789 | 240×320 | `ST7789_DRIVER`, 40 MHz | XPT2046 am Display-Bus | meist LED an 3,3 V |
| `guition4848` | **Guition ESP32-4848S040C_I** (4.0" kapazitiv, SKU 10100010), ESP32-S3 | 480×480 | RGB-Panel ST7701 (GFX Library for Arduino) | GT911 (I²C, kapazitiv) | GPIO38, PWM |

Nicht dabei: Module mit parallelem 8/16-Bit-Anschluss. Kapazitive RGB-Panels mit ESP32-S3 gibt es nur als `guition4848`.

## Verdrahtung

### Alle Umgebungen außer `cyd` (VSPI, Standardpins)
Alle Module hängen an denselben ESP32-Pins (DevKit, 30/38 Pin); Display und Touch teilen sich den SPI-Bus:

| Modul-Signal | ESP32 |
|---|---|
| VCC / 3,3 V | 3V3 |
| GND | GND |
| CS (LCD) | GPIO5 |
| RESET | GPIO26 |
| DC / RS | GPIO27 |
| SDI (MOSI) | GPIO23 |
| SCK | GPIO18 |
| LED (Hintergrundlicht) | 3V3 (oder ein GPIO, siehe unten) |
| SDO (MISO) | GPIO19 |
| T_CS (Touch) | GPIO33 |
| T_CLK / T_DIN / T_DO | wie SCK / MOSI / MISO |
| T_IRQ | nicht angeschlossen (wird nicht gebraucht) |

Beschriftung und Reihenfolge der Pins unterscheiden sich je Modul; maßgeblich sind die Signalnamen.

### Waveshare 3.5" RPi LCD (A) (`waveshare35`)
Aufsteckmodul für den Raspberry Pi mit 26 Pins am Stecker (SPI):

| Display-Pin | Signal | ESP32 |
|---|---|---|
| 1 (oder 17) | 3,3 V | 3V3 |
| 2 (oder 4) | 5 V | 5V / VIN |
| 6 (9, 14, 20, 25) | GND | GND |
| 11 | TP_IRQ | GPIO32 (optional, wird nicht gebraucht) |
| 18 | LCD_RS (DC) | GPIO27 |
| 19 | MOSI (LCD + Touch) | GPIO23 |
| 21 | TP_SO (MISO Touch) | GPIO19 |
| 22 | RST | GPIO26 |
| 23 | SCK (LCD + Touch) | GPIO18 |
| 24 | LCD_CS | GPIO5 |
| 26 | TP_CS | GPIO33 |

- 5 V **und** 3,3 V müssen beide angeschlossen sein (die Schieberegister/Pegelwandler auf dem Modul brauchen 5 V).
- Die Hintergrundbeleuchtung hängt fest an der Versorgung und ist nicht per Software dimmbar oder abschaltbar. Der `cfg`-Wert
  `b=` (Helligkeit/Nachtabsenkung des Plugins) wird empfangen, aber nicht umgesetzt; der Bildschirmschoner macht den Schirm nur schwarz.

### CYD (ESP32-2432S028R, `cyd`)
Das Board hat Display, Touch und ESP32 fertig verdrahtet, es ist nur zu flashen. Display an HSPI (MISO 12, MOSI 13, SCLK 14, CS 15, DC 2),
Touch am eigenen Bus (CLK 25, MISO 39, MOSI 32, CS 33), Hintergrundlicht an GPIO21 (PWM, der `cfg`-Wert `b=` wirkt).
Der Touch wird mit einer eigenen 3-Punkt-Kalibrierung abgeglichen (drei Kreuze antippen).

## Anpassungen
- **Pins:** in `platformio.ini` (Build-Flags `TFT_*`, `TOUCH_CS`, bei `cyd` `TOUCH_RAW_*`).
- **Drehung:** In der Web-Admin-Seite (SPI-Displays), als Vorgabe `ROTATION` 0–3 (Standard 1, Querformat) in `include/config.h` oder als Build-Flag `-DROTATION=3`. Bei Hochformat (0/2) zeichnet die Firmware 3 statt 4 Spalten.
  Nach einer Änderung wird der Touch beim Start neu kalibriert (die Kalibrierung wird je Drehung gespeichert).
- **Farben vertauscht / invertiert:** Build-Flags `-DTFT_RGB_ORDER=TFT_BGR` und/oder `-DTFT_INVERSION_ON` (bzw. `-DTFT_INVERSION_OFF`) ergänzen.
  Bei manchen CYD-Varianten (zwei USB-Buchsen) hilft statt `ILI9341_2_DRIVER` der Treiber `ILI9341_DRIVER` zusammen mit `-DTFT_INVERSION_ON`.
- **Ohne Touch:** das Flag `TOUCH_CS` (bzw. bei `cyd` `TOUCH_RAW`) weglassen und `BUTTON_PIN` setzen. Der Taster (gegen GND, interner Pull-up,
  z. B. `-DBUTTON_PIN=0` für die BOOT-Taste) weckt den Bildschirm auf und blättert sonst zur nächsten Seite. Ohne Touch sind Kacheln nur Anzeige.
- **Hintergrundlicht steuern:** Hängt die LED an einem GPIO, das Flag `-DTFT_BL=<Pin>` setzen (LED aktiv bei HIGH). Dann setzt die Firmware den `cfg`-Wert `b=`
  (0–100 %) per PWM um, und mit `SAVER_BACKLIGHT` (in %) wird das Licht im Bildschirmschoner gedimmt.

## Einrichtung
1. **HomeLite**: Plugin ESP32-Display, Seite *Displays* → *Display hinzufügen*, **Display-ID** vergeben (z. B. `flur`), Seiten und Kacheln anlegen.
2. **MQTT-Broker**: *Einstellungen → Erweiterungen → Eingebauter MQTT-Broker* einschalten und einen **Benutzer** für das Display anlegen
   (anonyme Verbindungen sind dort standardmäßig verboten, TLS wird nicht unterstützt: nur im Heimnetz oder über ein VPN verwenden).
3. Bauen und flashen (PlatformIO):
   ```bash
   cd firmware/esp32-display
   pio run -e waveshare35 -t upload     # Umgebung aus der Tabelle oben wählen
   pio device monitor
   ```
   Beim ersten Start den Touch kalibrieren (vier Ecken antippen, bei `cyd` drei Kreuze).
4. **WLAN und HomeLite eintragen:** Mit dem Handy das WLAN `HomeLite-Panel` verbinden, `http://192.168.4.1` öffnen und WLAN, MQTT-Server (Adresse von HomeLite, Benutzer und Passwort aus Schritt 2),
   **Display-ID** und Themenpräfix eintragen (müssen mit HomeLite übereinstimmen), speichern. Das Display startet neu und verbindet sich.
   *Alternativ* (z. B. um die Werte schon beim Bauen einzubrennen): `cp include/config.example.h include/config.h` und ausfüllen; die Werte gelten als Vorgabe, bis auf der Web-Admin-Seite gespeichert wird.
   `include/config.h` steht in `.gitignore` (enthält Zugangsdaten).

## Technik
- Display: TFT_eSPI, Treiber und Pins je Umgebung per Build-Flags (die Bibliothek bleibt unverändert); Touch XPT2046 über TFT_eSPI am Display-Bus, bei `cyd` über `XPT2046_Touchscreen` am eigenen Bus
- Layout: Kachelgrößen werden beim Start aus Breite/Höhe des Displays berechnet; der Bildschirmschoner nutzt ein Sprite (höchstens 340×100 Pixel)
- MQTT: PubSubClient mit Puffer 1024 Byte (Layout-Nachrichten sind länger als der Standardpuffer)
- Plattform: `espressif32@6.9.0` (Arduino-Core 2.x), Bibliotheken `TFT_eSPI`, `PubSubClient`
- Die eingebauten Fonts haben keine Umlaute; Texte werden als ae/oe/ue/ss dargestellt
- Das Plugin selbst ändert sich durch die Firmware nicht; das Protokoll steht in [Plugin-Anleitung](../../plugins-example/esp32-display/LIESMICH.md)


## Guition ESP32-4848S040C_I (`guition4848`)
Das 4"-Modul mit 480×480 Pixeln und kapazitivem Touch ist ein fertiges Board (ESP32-S3, 16 MB Flash, 8 MB PSRAM): **keine Verdrahtung nötig**,
Display, Touch und Hintergrundlicht sind fest verbunden. Es wird nur per USB-C an den Rechner zum Flashen und später zur Stromversorgung (5 V) angeschlossen.

| Teil | Anschluss am Board |
|---|---|
| Panel ST7701 (RGB, 16 Bit) | DE 18, VSYNC 17, HSYNC 16, PCLK 21, B 4/5/6/7/15, G 8/20/3/46/9/10, R 11/12/13/14/0 |
| ST7701-Konfiguration (3-Draht-SPI) | CS 39, SCK 48, MOSI 47 |
| Touch GT911 (I²C, Adresse 0x5D oder 0x14) | SDA 19, SCL 45 |
| Hintergrundlicht | GPIO38 (PWM) – der `cfg`-Wert `b=` (Nachtabsenkung) und der Bildschirmschoner dimmen es |

### Flashen ohne PlatformIO (Browser-Installer)
Im Ordner [`installer/`](installer/) liegt ein fertiges Image mit Installer-Seite (ESP Web Tools, nur Chrome oder Edge am Computer):
```
cd firmware/esp32-display/installer
python3 -m http.server 8000        # dann http://localhost:8000 im Browser öffnen, "Installieren" klicken
```
Board per USB-C anschließen, den USB-Anschluss wählen, fertig. Danach WLAN `HomeLite-Panel` verbinden und `http://192.168.4.1` öffnen (siehe oben, Schritt 4 der Einrichtung).
Spätere Updates ohne Kabel: Web-Admin-Seite → *Firmware-Update* → `homelite-panel-guition4848-update.bin` (**nicht** die Installer-Datei).
Neu bauen (z. B. nach eigenen Änderungen): `sh installer/build.sh` (ohne `include/config.h`, sonst landen Zugangsdaten im Image).
Unter Linux: `sudo usermod -aG dialout $USER`, neu anmelden und `sudo apt remove brltty`, sonst kann der Browser den USB-Anschluss nicht öffnen.

### Mit PlatformIO
```
pio run -e guition4848 -t upload
```
Ein `include/config.h` ist nicht mehr nötig; WLAN und HomeLite trägst du danach auf der Web-Admin-Seite ein.
Unterschiede zu den SPI-Umgebungen:
- Kein Kalibrieren nötig (der GT911 liefert fertige Koordinaten, die Schaltfläche „Kal." entfällt).
- Die Kacheln, die Kopfzeile und der Bildschirmschoner nutzen glatte U8g2-Schriften mit Umlauten (Bibliothek `U8g2`, nur für die Schriftdaten). Die Einrichtungs- und Warteseiten verwenden noch die eingebaute 5×7-Schrift (Größen: `-DFONT_SCALE_2=…`, `-DFONT_SCALE_4=…`, `-DFONT_SCALE_7=…`).
- Symbole neu erzeugen oder erweitern: `python3 tools/gen_icons.py <…/node_modules/@tabler/icons/icons/outline>` (schreibt `src/icons.h` und die Auswahlliste `icons.json` des Plugins; Liste in `tools/gen_icons.py`).
- 480×480 ergibt 4 Spalten × 3 Reihen, also die vollen 12 Kacheln je Seite.
- Flackert oder rauscht das Bild: Pixeltakt senken (`-DRGB_PCLK_HZ=9000000`). Sind die Berührungen gespiegelt oder vertauscht: `-DTOUCH_FLIP_X`, `-DTOUCH_FLIP_Y` bzw. `-DTOUCH_SWAP_XY`.
- Der Bildschirmschoner zeichnet die wandernde Uhr in einen Zwischenspeicher (PSRAM), das Modul braucht deshalb die Variante mit PSRAM (Standard bei diesem Board).
- **Nicht auf echter Hardware getestet.** Die Pinbelegung und die ST7701-Initialisierung stammen aus der Dokumentation der Bibliothek und von Community-Projekten für dieses Board; die Firmware kompiliert und linkt.
