<p align="center">
  <img src="assets/homelite-logo.svg" alt="HomeLite" width="520">
</p>

<p align="center">
  <a href="LICENSE"><img alt="Lizenz: MIT" src="https://img.shields.io/badge/Lizenz-MIT-green"></a>
  <img alt="Node.js 22+" src="https://img.shields.io/badge/node-%E2%89%A5%2022-339933?logo=nodedotjs&logoColor=white">
  <a href="https://paypal.me/RolandFriedl"><img alt="Spenden über PayPal" src="https://img.shields.io/badge/spenden-PayPal-0070ba?logo=paypal&logoColor=white"></a>
</p>

# HomeLite

**Schlanke, selbst betriebene Hausautomatisierung mit Node.js.** Läuft auf einem Heimserver oder einem Raspberry Pi (ab Pi 2). Kein Cloud-Konto nötig, kein Build-Schritt, alle Daten in einer einzigen SQLite-Datei.

| Dashboard | Energie | Flow-Editor |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Energie](docs/screenshots/energy.png) | ![Flow-Editor](docs/screenshots/flows.png) |

<sub>Die Screenshots zeigen erfundene Beispieldaten.</sub>

## Warum HomeLite

- **Genügsam** – ein Node.js-Prozess, eine SQLite-Datei, startet in Sekunden, läuft auf einem Raspberry Pi 2
- **Lokal zuerst** – funktioniert vollständig im Heimnetz; Cloud-Dienste sind optional und werden nur von Plugins genutzt, die du aktivierst
- **Nichts zu kompilieren** – `npm install`, `node server.js`, fertig
- **Erweiterbar** – Plugins ergänzen Geräte, Seiten und Automations-Aktionen ohne System-Update
- **KI-fähig** – eingebauter MCP-Server, damit ein KI-Assistent Geräte lesen und steuern und Automationen entwerfen kann

## Funktionen

- **Geräte:** MQTT (Broker eingebaut), Shelly (Gen1 CoIoT, Gen2+), HTTP-Sensoren, Matter, Status von Mediaplayern, Wetterstationen, Taupunktberechnung, virtuelle Geräte
- **Automationen:** Auslöser, Bedingungen (UND/ODER, „ausgelöst durch“), Modi, Sonnenauf-/untergang, Webhooks
- **Flows (Plugin):** visueller Knoten-Editor für komplexe Abläufe – siehe [docs/FLOWS.md](docs/FLOWS.md)
- **Energie:** PV, Batterie und Netz, Tages- und Monatssummen, Viertelstunden-Netzspitzen mit 5-Tage-Rückblick
- **Heizung, Handy-Geofencing, „Wo ist?“-Karte**
- **KI-Zugriff (MCP):** Ein MCP-fähiger Assistent kann Geräte lesen und steuern und Automationen entwerfen. So angelegte Automationen und Flows sind immer zuerst **ausgeschaltet**.
- **Plugins:** Erweiterungen ohne System-Update – [docs/PLUGINS.md](docs/PLUGINS.md)
- **Komfort:** anpassbares Dashboard, Verlauf, Backup und Wiederherstellung, Update per Klick

## Schnellstart

Benötigt Node.js 22 oder neuer.

```bash
git clone https://github.com/friedlro/Homelite.git
cd Homelite
npm install --omit=dev
node server.js          # http://<server>:3100
```

Das erste Login-Passwort wird beim ersten Start in der Konsole (bzw. im Protokoll) ausgegeben:
`journalctl -u homelite | grep -i passwort`

Betrieb als Dienst (systemd), Raspberry-Pi-Images und Updates: [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Plugins (`plugins-example/`)

Plugins sind optional. Nichts aus dieser Liste ist aktiv, bevor du es installierst und einschaltest.

| Plugin | Zweck |
|---|---|
| `flows` | Visueller Flow-Editor: Webhooks, MQTT, Unterflows, Ausführungsverlauf, eigene Knoten |
| `zigbee` | Zigbee direkt über den ZHA-Kern (zigpy/bellows/zha-quirks), ohne Zigbee2MQTT: Sonoff Dongle Max (Netzwerk/USB), automatische Erkennung, Anlernen, Kanalwechsel, Backup/Wiederherstellung |
| `zigbee2mqtt` | Zigbee-Geräte über eine Zigbee2MQTT-Instanz: automatische Erkennung, Anlernen, Umbenennen, Einrichtungsassistent |
| `zwave` | Z-Wave über zwave-js-server: Schalter, Dimmer, Schlösser, Thermostate, Sensoren, Taster |
| `tuya` | Tuya-/Smart-Life-Geräte, lokal (LAN) mit Cloud als Rückfall |
| `philips-hue` | Hue-Bridge |
| `alexa` | Hue-Emulation, damit Echo-Geräte freigegebene Lichter und Schalter im Heimnetz steuern |
| `tapo-kamera` | Tapo-Kameras, nur lokal (ONVIF/RTSP): Bewegungs- und Personenerkennung als Geräte, Standbild, Live-Ansicht, Schwenk-/Neigepositionen |
| `alarmzentrale` | Alarmlogik: frei wählbare Sensoren und Sirenen, Zuhause/Abwesend, Verzögerungen, PIN, Protokoll |
| `esp32-display` | ESP32 mit SPI-Touchdisplay als Wandpanel; Firmware liegt bei: [firmware/esp32-display](firmware/esp32-display/README.md) |
| `bmw` | Fahrzeugdaten von BMW/MINI über die offizielle Kundendaten-Schnittstelle des Herstellers (nur lesend) |
| `wireguard` | WireGuard-VPN-Server: Benutzer, Rechte, Geräte/Zugangspunkte, Download der Client-Konfiguration, Adresse aus DuckDNS |
| `leapmotor` | Fahrzeugdaten und Fernbefehle für Leapmotor. **Inoffiziell, experimentell** – siehe Hinweis unten |
| `tomons-wallbox` | Mobile Wallbox von Tomons: Leistung, Energie, Kabelzustand, Ladestrombegrenzung. **Inoffiziell, experimentell** – siehe Hinweis unten |
| `shelly-topac` | Shelly-TopAC-Wallbox |
| `powercalc` | Berechneter Verbrauch von Geräten ohne eigene Messung |
| `siocs-heizung` | Fernwärmeregler über dessen Webportal: Sensoren, Betriebsart, Zeitprogramme |
| `claude` | Chat-Assistent in HomeLite, nutzt eine lokal installierte Claude-Code-CLI und dein eigenes Konto |
| `ssh` | SSH-Zugriff für die KI-Anbindung |
| `systemmonitor` | CPU, Arbeitsspeicher, Temperatur und Plattenbelegung des Servers, mit Warnungen |
| `tailscale` | Tailscale-Status, Geräte im Tailnet, Warnung, wenn etwas ins Internet freigegeben ist |
| `family-locator` | Familienortung mit der kostenlosen App OwnTracks: Karte, Fahrten, Akku-/Status-Sensoren, verschlüsselte Nachrichten, optionale Unfall-Abfrage |
| `muellkalender` | Müllabfuhrkalender |
| `erreichbarkeit` | Erreichbarkeitsprüfung für Geräte und Adressen |
| `duckdns` | DuckDNS-Client |

Installation: *Einstellungen → Erweiterungen → Plugins* (Datei oder URL) oder den Ordner nach `data/plugins/<id>` kopieren. Der Abschnitt „Verfügbare Plugins“ listet alles aus diesem Repository zur Installation per Klick und zeigt Updates an, wenn es eine neuere Version gibt.

### Hinweis zu inoffiziellen Anbindungen

Als **inoffiziell** gekennzeichnete Plugins sprechen mit Diensten, für die der Hersteller keine öffentliche, dokumentierte Schnittstelle anbietet. Sie dienen der privaten Interoperabilität mit Geräten und Konten, die **dir gehören**, und:

- sie sind von den jeweiligen Herstellern weder unterstützt noch genehmigt,
- sie können jederzeit aufhören zu funktionieren,
- ihre Nutzung kann durch die Nutzungsbedingungen des jeweiligen Anbieters eingeschränkt sein – das zu prüfen und über die Nutzung zu entscheiden, liegt in deiner Verantwortung,
- sie werden ohne Zugangsdaten, Zertifikate oder Schlüssel ausgeliefert; diese bringst du selbst mit.

## Firmware (`firmware/`)

Firmware für eigene Geräte, die mit HomeLite zusammenarbeiten. Sie ist von den Plugins getrennt und wird nicht mit ihnen installiert.

| Ordner | Zweck |
|---|---|
| [`firmware/esp32-display`](firmware/esp32-display/README.md) | ESP32 mit gängigen SPI-Displays (PlatformIO, je Controller eine Umgebung: ILI9341, ILI9486, ILI9488, ST7796, ST7789) und Guition ESP32-4848S040 für das Plugin `esp32-display`: Seiten und Kacheln aus HomeLite, Schalten per Berührung, Bildschirmschoner mit Uhr |

## Dokumentation

| Datei | Inhalt |
|---|---|
| [docs/INSTALLATION.md](docs/INSTALLATION.md) | Installation, systemd, Raspberry Pi, Update, Backup |
| [docs/SICHERHEIT.md](docs/SICHERHEIT.md) | Schutzmaßnahmen, Empfehlungen, Betrieb ohne root |
| [docs/HANDBUCH.md](docs/HANDBUCH.md) | Vollständiges Handbuch aller Funktionen |
| [docs/FLOWS.md](docs/FLOWS.md) | Plugin Flows: Knoten, Ausdrücke, Fehlerbehandlung, Erweitern |
| [docs/PLUGINS.md](docs/PLUGINS.md) | Plugin-Schnittstelle (Server, Oberfläche, MQTT, Webhook, MCP) |
| [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) | Aufbau des Codes und Datenflüsse |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Änderungen je Version |

## Sicherheit

Anmeldung per Passwort mit signiertem Cookie; MCP und Webhooks verlangen ein geheimes Token. HomeLite gehört ins Heimnetz. Für den Zugriff von außen ein VPN oder einen Reverse-Proxy mit HTTPS verwenden. Von außen antworten ohne weitere Einstellung nur die per Schlüssel geschützten Pfade `/mcp`, `/hook`, `/trigger` und `/where.html`, mit Anfragenbegrenzung und Scanner-Sperre (Ausnahme: Tailscale Funnel) – Einzelheiten in [docs/SICHERHEIT.md](docs/SICHERHEIT.md).

Plugins und Flows laufen mit den Rechten des HomeLite-Dienstes. Installiere nur Plugins, denen du vertraust.

Persönliche Daten (`data/`) sind über `.gitignore` vom Repository ausgeschlossen.

## Haftungsausschluss

HomeLite ist ein privates Open-Source-Projekt und wird **„wie besehen“, ohne jede Gewährleistung** bereitgestellt, wie in der [MIT-Lizenz](LICENSE) festgehalten (maßgeblich ist der englische Lizenztext).

- **Kein Sicherheitsprodukt.** HomeLite, einschließlich der Alarm-, Schloss-, Heizungs-, Fahrzeug- und Ladefunktionen, ist nicht zertifiziert und darf nicht zum Schutz von Personen oder Sachen eingesetzt werden. Verwende es nicht als einzige Absicherung, wo ein Ausfall Schaden oder Verletzungen verursachen könnte.
- **Netzspannung und Fahrzeuge.** Elektroinstallationen gehören in die Hände einer Elektrofachkraft. Für jeden Befehl an deine Geräte, Heizung, dein Fahrzeug oder Ladegerät bist du selbst verantwortlich.
- **Datenschutz.** Wenn du Kameras, Ortung oder Anwesenheitserkennung nutzt, bist du für die Einhaltung des für dich geltenden Datenschutzrechts verantwortlich, einschließlich der Information von Mitbewohnern und Besuchern.
- **Dienste Dritter.** Du bist dafür verantwortlich, die Bedingungen der verbundenen Dienste und Konten einzuhalten.

## Marken

Alle in diesem Repository genannten Produktnamen und Marken gehören ihren jeweiligen Inhabern. Sie dienen nur der Beschreibung der Kompatibilität. HomeLite ist ein unabhängiges Projekt und steht **in keiner Verbindung zu diesen Unternehmen oder Projekten und wird von ihnen weder unterstützt noch gesponsert**.

## Code von Dritten

Einige Plugins enthalten Open-Source-Bestandteile Dritter unter deren eigenen Lizenzen. Lizenztexte und Hinweise liegen in den jeweiligen Plugin-Ordnern (`NOTICE.md`, `LICENSE-*`).

## Lizenz

[MIT](LICENSE) © Roland Friedl

## Projekt unterstützen

HomeLite ist kostenlos und werbefrei. Wenn es dir nützt, freue ich mich über eine freiwillige Spende: [paypal.me/RolandFriedl](https://paypal.me/RolandFriedl). Spenden sind freiwillig und begründen keinen Anspruch auf Unterstützung oder sonstige Leistungen.

Fehler und Ideen: [GitHub Issues](https://github.com/friedlro/Homelite/issues).
