# Änderungen

## 1.36.10

- **Sicherheit (wichtig):** KI-Zugriff konnte Schlösser und Auto trotz abgeschaltetem „Aufsperren“ öffnen (über „aus“/„umschalten“ oder selbst angelegte Automationen). Die Grenzen gelten jetzt zentral für alles, was die KI auslöst. Unscharf schalten kann die KI gar nicht mehr; ohne „Steuern“ bleiben von ihr angelegte oder geänderte Automationen ausgeschaltet.
- **Sicherheit:** Ein gefälschtes CoIoT-Paket kann kein Shelly mit Passwort mehr auf eine fremde Adresse umleiten (IP-Wechsel bei solchen Geräten bitte selbst eintragen). Speicherüberlauf durch CoIoT-Pakete und Absturz durch fehlerhafte MQTT-Nachrichten behoben.
- **Sicherheit:** Der Header `Tailscale-Funnel-Request` gilt nur noch zusammen mit einer `*.ts.net`-Adresse. Änderungen über die API verlangen immer `Content-Type: application/json`. Anmeldesperre nicht mehr umgehbar, „Überall abmelden“ beendet auch Live-Verbindungen, neue Dateien nur für den Dienstbenutzer lesbar.
- Node im SD-Karten-Image 22.24.0; `install.sh` aktualisiert die Python-Pakete. ESP32-Panel 1.5.1: Web-Verwaltung lehnt Anfragen fremder Webseiten ab.
- Plugins bitte gesondert aktualisieren: Alarmzentrale 1.1.1, Alexa 1.0.2, Claude 1.1.1, ESP32-Display 1.5.2, Family Locator 1.0.1, Flows 1.0.3, Leapmotor 1.0.1, SIOCS 1.2.1, SSH 1.3.1, Tapo 1.0.3, Tomons 1.2.3, Tuya 1.2.1, WireGuard 1.0.2, Zigbee 1.6.1, Zigbee2MQTT 1.4.1.

## 1.36.9

- **Sicherheit (wichtig): Plugin „Flows“ 1.0.2.** Ausdrücke `{{ }}` und Code-Knoten konnten die abgeschottete Umgebung verlassen und damit auf den Server zugreifen. Betroffen waren auch importierte Flows und von der KI angelegte Flows mit Ausdrücken. Bitte das Plugin gesondert aktualisieren (Einstellungen → Erweiterungen → Plugins).
- Bibliotheken aktualisiert: `ws` (bekannte Überlastungs-Lücken) und `mqtt` 5.18, `@matter/main` 0.18.2.
- MQTT-Broker: Obergrenzen für gespeicherte Topics, Abos je Verbindung und nicht abgeholte Daten.
- Ungültige Web-Adressen werden sofort abgewiesen; Fehlversuchsliste des KI-Zugriffs wird aufgeräumt.
- Plugins „Alexa“ 1.0.1 (nur Heimnetz) und „Tapo Kameras“ 1.0.2 (ffmpeg nur mit Netzwerk-Protokollen).

## 1.36.8

- **Sicherheit:**
  - Hinter einem Reverse-Proxy (nginx, Caddy, Cloudflare Tunnel …) zählt jetzt die rechte Adresse aus `X-Forwarded-For`, also die, die der Proxy selbst angehängt hat. Zuvor konnte ein Angreifer mit einem selbst gesetzten Header die Anmeldesperre und die Sperre „von außen“ umgehen.
  - Änderungen von fremden Seiten (Browser-Header `Sec-Fetch-Site: cross-site/same-site`) werden abgelehnt, zusätzlich zu `SameSite=Strict`.
  - Content-Security-Policy ergänzt: `base-uri`, `form-action`, `object-src`.
  - MQTT-Broker: nach 10 falschen Anmeldungen je Adresse 10 Minuten Sperre (der eigene Rechner nie), gleiche Rechenzeit für bekannte und unbekannte Benutzer, höchstens 300 Verbindungen.
  - KI-Zugriff (MCP): Fehlversuche werden je echter Client-Adresse gezählt (hinter einem Proxy sperrten Fremde sonst den KI-Zugriff für alle).

## 1.36.7

- **Plugin „Powercalc“ 1.0.0 (neu) und Energie-Dashboard:** Berechnet den Verbrauch von Geräten ohne eigene Messung (Lampen, Steckdosen, Fernseher …) nach dem Vorbild von Powercalc für Home Assistant. Plugins können Leistungs-Sensoren jetzt über `api.energy.setConsumers(ids)` als Einzelverbraucher an das Energie-Dashboard melden; sie erscheinen dort mit „≈“ (berechnet). Neu im Dashboard: „Nicht erfasst (jetzt)“ = Hausverbrauch minus Summe der Einzelverbraucher.

## 1.36.6

- **Plugin „Family Locator“ 1.0.0 (neu):** Familienortung mit der App OwnTracks. Empfang per Webhook oder MQTT, Entschlüsselung (libsodium), Karte mit Akku, Tempo und Status, Fahrten mit Strecke, Sensoren pro Person, Funkloch-Erkennung, Weiterleitung an die Anwesenheit (Zonen), Live-Modus (MQTT), optionale Unfall-Abfrage, KI-Werkzeuge `familie_status` und `familie_fahrten`. Mit simulierten OwnTracks-Nachrichten geprüft (Entschlüsselung, Fahrt, Unfall-Abfrage, Funkloch), nicht mit echten Handys und nicht in der Oberfläche.

## 1.36.5

- Behoben: Der Bereich „Wächter“ unter Einstellungen → System blieb leer. Außerdem schreibt der Wächter dieselbe Meldung „Automationen zeigen auf gelöschte Geräte“ nur noch einmal ins Protokoll (nicht jede Minute).

## 1.36.4

- Wächter stellt Automationen selbst um: Bekommt ein Zigbee-/Plugin-Gerät beim erneuten Anlernen oder Neuanlegen eine neue ID, werden alle Automationen automatisch auf das Nachfolgegerät (gleiches Plugin und gleicher Schlüssel, sonst gleicher Name) umgestellt. Änderung steht im Wächter-Protokoll, dazu eine Benachrichtigung. Nur Geräte, die HomeLite ab diesem Update kennt, können zugeordnet werden; alles andere meldet der Wächter weiterhin als „gelöschtes Gerät“.

## 1.36.3

- Wächter: erkennt Automationen, die auf gelöschte Geräte zeigen (passiert z. B. wenn ein Zigbee-Gerät neu angelernt wird und neue Geräte-IDs bekommt – die Automation läuft dann still nie). Meldung in Einstellungen → System → Wächter und als Benachrichtigung (max. 1× pro Tag).

## 1.36.2

- Behoben: HomeLite war um Mitternacht bis zu 26 s nicht ansprechbar. Ursache: Der Datenträger des Servers ist täglich ca. 00:00–00:10 extrem langsam (Zugriffszeit 140–200 ms statt 6 ms, vermutlich Sicherung oder Last auf dem VM-Host), und jeder Datenbank-Schreibvorgang wartete auf den Datenträger. Die Datenbank läuft jetzt im WAL-Modus (synchronous=NORMAL): Schreibvorgänge warten nicht mehr auf jeden einzelnen Sync. Bei Stromausfall können höchstens die letzten Sekunden fehlen, die Datenbank bleibt konsistent.

## 1.36.1

- Behoben: HomeLite war alle paar Minuten 5–9 Sekunden nicht ansprechbar. Ursache war das Speichern der Verlaufswerte (je Gerät ein eigener Datenbank-Schreibvorgang mit Datenträger-Sync, alle 5 min); es wird jetzt in einem einzigen Vorgang geschrieben.

## 1.36.0

- Wächter: HomeLite überwacht sich selbst und jede Erweiterung jede Minute. Erweiterung nicht gestartet, eigene Gesundheitsprüfung (health) schlägt fehl oder alle ihre Geräte sind über 10 min offline → nach 3 Prüfungen in Folge wird sie automatisch neu gestartet (max. 3× pro Stunde, danach Meldung „dauerhaft gestört“) und du bekommst eine Benachrichtigung.
- HomeLite selbst: Blockade des Programms (>5 s), Arbeitsspeicher über 1,5 GB (Neustart unter systemd) und fast voller Datenträger werden erkannt und gemeldet.
- Einstellungen → System: Anzeige „Wächter“ mit Zustand je Erweiterung und den letzten Ereignissen.
- Plugin-API: Erweiterungen können optional `health()` liefern → `{ ok, msg }`.

## 1.35.1

- Dashboard bleibt aktuell: Die Live-Verbindung sendet alle 20 s ein Lebenszeichen; die Oberfläche erkennt tote Verbindungen (Handy im Hintergrund, WLAN-Wechsel, Neustart) und lädt den Zustand dann komplett neu. Beim Zurückkehren in die App wird sofort aktualisiert.

## 1.35.0

- Einstellungen → System: „HomeLite täglich neu starten um …“ – Uhrzeit frei wählbar, einmal pro Tag, nie direkt nach einem Start.
- Neue Automations-Aktion „HomeLite neu starten“ (z. B. täglich um 03:00). Läuft HomeLite unter systemd, startet es von selbst wieder; direkt nach einem Start (unter 3 Minuten) wird der Befehl ignoriert, damit keine Neustart-Schleife entsteht.

## 1.34.0

- Verlauf je Gerät: langer Druck (Touch/Maus) oder Rechtsklick auf eine Gerätekachel im Dashboard öffnet den Verlauf – Kurve für Sensoren und Thermostate, Ein/Aus-Leiste für Schalter, Lichter und Binärsensoren, dazu die Ereignisse (wer/was hat geschaltet). Zeitraum 6 h / 24 h / 3 Tage / 7 Tage.
- Werte werden ab dem Update aufgezeichnet (10 Tage, wertgleiche Punkte werden zusammengefasst); frühere Werte gibt es nicht.

## 1.33.0

- Geräte-Seite übersichtlicher: Gruppen-Reiter (Zigbee, Shelly, Tasmota, MQTT, Plugins …) alphabetisch, Geräte alphabetisch sortiert (umschaltbar auf „Neueste zuerst“).
- Neue Spalte „Hinzugefügt“ mit Datum und Uhrzeit. Bereits vorhandene Geräte zeigen „–“ (Datum unbekannt), neue Geräte werden ab jetzt automatisch datiert.

## 1.32.2

- Energie: die Wallbox des neuen Plugins „Shelly TopAC Wallbox“ wird automatisch als EV-Charger erkannt (Leistung, Zählerstand, Kosten).
- Neues Plugin „Shelly TopAC Wallbox“ 1.0.0 (lokal per HTTP): Laden starten/stoppen, Ladestrom 6–16 A, Leistung, Spannung, Sitzungs- und Gesamtenergie.

## 1.32.1

- Energie-Kosten: Bezeichnung „Wallbox“ in der Verbrauchs- und Kostenansicht durchgängig „EV-Charger“ genannt (passend zum Energiefluss).

## 1.32.0

- Energie: EV-Charger (Wallbox) wird im Energiefluss als eigener Verbraucher dargestellt, wie auf Venus OS – mit Ladeleistung und Status (lädt/bereit). Das Haus zeigt im Fluss die Last ohne Wallbox. Auch als Zeile auf der ⚡-Energie-Kachel, wenn geladen wird.

## 1.31.0

- Automationen: neue Bedingung „Datum / Zeitraum“ – Regel nur ab/bis einem Datum ausführen, optional jedes Jahr wiederholen (Jahr wird ignoriert, Zeiträume über den Jahreswechsel möglich).

## 1.30.1

- Plugin-API: `api.devices.get(key)`; `ensure` trägt für Geräte ohne Raum den Raum nach.

## Plugin „Zigbee direkt“ 1.4.1

- Temperatur, Batterie, Helligkeit … übernehmen den Raum des zugeordneten alten Geräts; doppelte LQI-/Signal-Werte entfernt.

## Plugin „Zigbee direkt“ 1.3.0
- **Echtzeit:** Die Zigbee-Seite aktualisiert Werte, Erreichbarkeit und Ereignisse live (höchstens etwa 1× pro Sekunde), vorher nur bei Geräteänderungen. Neu: „↻ Alle jetzt abfragen“ liest die aktuellen Werte netzbetriebener Geräte direkt aus (parallel, je Wert max. 15 s); Batteriegeräte schlafen und werden nur einzeln auf Wunsch versucht. Optional zyklische Abfrage (Einstellung „Minuten“, Standard aus) und MCP-Tool `zha_abfragen`. Mit Simulation geprüft, nicht mit echten Geräten.

## 1.30.0
- **Lichter: Farbe und Weißton wählbar (Plugin-Lichter):** Hat ein Licht Farbe/Weißton (Plugin meldet `caps: ['brightness','color','ct']`), zeigt die Kachel Farbfelder (Rot, Orange, Gelb, Grün, Türkis, Blau, Violett, Pink), einen Farbwähler, Weißtöne (Kerze, Warmweiß, Neutral, Kaltweiß) und einen Kelvin-Regler. Neue Aktionen `color` (#rrggbb) und `ct` (Kelvin) für Automationen, die Historie und die KI-Steuerung. Bedienelemente und Aktionen mit Simulation geprüft, nicht mit echter Lampe.

## Plugin „Zigbee direkt“ 1.2.0
- Farbe und Weißton für Zigbee-Lichter: das Plugin meldet die Farbmodi der Lampe (xy/Farbtemperatur), setzt Farbe über CIE-xy und Weißton in Mired (innerhalb des Bereichs der Lampe) und zeigt die aktuelle Farbe bzw. den Weißton an. Braucht Kern 1.30.0. Umrechnung geprüft, nicht an einer echten Lampe.

## Plugin „Zigbee direkt“ 1.1.0
- **Altes Gerät zuordnen:** Knopf „⇄ Altes Gerät zuordnen“ je Entität; ein vorhandenes HomeLite-Gerät (z. B. von Zigbee2MQTT) wird zum Zigbee-Eintrag, mit ID, Name, Raum und Automationen. Braucht Kern 1.29.9. Logik mit Simulation geprüft, nicht mit echten Geräten.

## 1.29.9
- **Plugins: Geräte eines anderen Plugins übernehmen:** `api.devices.ensure({ adopt })` konnte nur Platzhalter und Geräte ohne Plugin übernehmen; jetzt auch Geräte, die einem anderen Plugin gehören (z. B. von „Zigbee (Zigbee2MQTT)“ zu „Zigbee direkt“). ID, Name, Raum und damit Automationen bleiben erhalten.

## Plugin „Zigbee direkt“ 1.0.6
- Nach Plugin-Updates blieben alte Brücken-Prozesse am Leben und hielten die einzige Verbindung zum Dongle. Das Plugin merkt sich jetzt die PID und beendet eine übrig gebliebene Brücke beim Start; das Beenden wird nach 6 s erzwungen.

## Plugin „Zigbee direkt“ 1.0.5
- Fix: Nach erfolgreicher Verbindung zum Dongle brach das Plugin beim Auslesen der Geräteliste mit `AttributeError: 'ZigbeeDevice' object has no attribute 'zigpy_device'` ab (falscher Attributname der ZHA-Bibliothek, jetzt `device`). Dadurch blieb die Verbindung offen und weitere Versuche liefen in Zeitüberschreitungen. Ein einzelnes defektes Gerät kann den Start nicht mehr verhindern; eine halb gestartete Verbindung wird freigegeben. Die Attributnamen wurden gegen die Bibliothek geprüft; ein Lauf mit echtem Dongle steht aus.

## Plugin „Zigbee direkt“ 1.0.4
- Der Verbindungsaufbau zum Dongle bricht nach 120 s mit einer verständlichen Meldung ab, statt zu hängen; bei einem Netz-Konflikt füllt kein langer Traceback mehr das Protokoll.

## Plugin „Zigbee direkt“ 1.0.3
- **Datenbank zurücksetzen** (Knopf beim Dongle): für Werksreset oder Dongle-Tausch; die alte Datenbank wird als `zigbee.db.bak-…` beiseitegelegt.
- **Zigbee2MQTT-Backup einlesen:** ZIP aus Zigbee2MQTT (enthält `coordinator_backup.json`) hochladen; Netzwerkschlüssel, Kanal und PAN-ID lassen sich dann auf den Dongle schreiben, die Gerätenamen aus `configuration.yaml` werden übernommen. Geräte müssen sich danach selbst wieder melden (batteriebetriebene beim Aufwachen). Nicht an echter Hardware geprüft; ZIP-Einlesen und Namensübernahme mit einer selbst gebauten Beispieldatei getestet.
- Restore trägt das neue Netz in die Datenbank ein, damit beim Neustart kein Netz-Konflikt gemeldet wird.

## Plugin „Zigbee direkt“ 1.0.2
- Netz-Konflikt: Meldet der Dongle ein anderes Zigbee-Netz als in der Plugin-Datenbank steht („Radio network settings are not compatible with most recent backup“), versucht das Plugin nicht mehr endlos, sondern zeigt beide Netze (Kanal, PAN-ID, Adresse) und lässt wählen: Netz des Dongles übernehmen (Datenbank wird beiseitegelegt) oder gespeichertes Netz auf den Dongle schreiben. Ablauf mit simulierter Brücke geprüft, nicht am Dongle.

## Plugin „Zigbee direkt“ 1.0.1
- Fix: Das Backup las beim Dongle Max die Geräte-Kindliste aus und die Verbindung brach dabei ab („Connection has been closed“); das Backup kommt jetzt ohne diese Liste aus (für die Netzwiederherstellung nicht nötig). Außerdem starteten Brücke und Plugin nach einem Verbindungsverlust gleichzeitig neu („läuft bereits“) – behoben. Ursache des Abbruchs nicht sicher geklärt (siehe LIESMICH: nur eine Verbindung zum Dongle).

## Plugin „Zigbee direkt“ 1.0.0 (neu, `plugins-example/zigbee`)
- Eigenständiges Zigbee-Plugin ohne Zigbee2MQTT: Python-Brücke mit dem ZHA-Kern (zigpy, bellows, zha, zha-quirks) hält den Dongle selbst – Sonoff Dongle Max per Netzwerk oder USB, weitere Funkchips (Z-Stack, ConBee, XBee, ZiGate) wählbar. Installation der Python-Umgebung per Knopf, Anlernen, automatische Geräte (Licht, Schalter, Rollo, Schloss, Thermostat, Sensoren, Taster), Konfigurations-Entitäten auf der Seite, Kanalwechsel, Backup/Restore im „Open Coordinator“-Format. **Nicht mit echter Hardware getestet** (nur Pakete, Brücken-Start bis zum Funkchip, Zuordnung und Seite mit Simulation).

## 1.29.8
- **Anwesenheit: Uhrzeit von Weggehen und Ankunft:** Pro Person merkt sich HomeLite, wann sie zuletzt die Zone „Zuhause“ verlassen hat und wann sie wieder angekommen ist (bleibt nach Neustart erhalten). Anzeige auf den Seiten „Anwesenheit“ und „Ort“ sowie im Dashboard-Baustein: unterwegs → „Weg seit 08:15“, zuhause → „Angekommen 17:30 · zuletzt weg 08:15 – 17:30“. Gezählt wird ab diesem Update; für schon bekannte Personen erscheint die Zeit erst beim nächsten Weggehen bzw. bei der nächsten Ankunft. Mit simulierten Standortdaten geprüft.

## 1.29.7
- **Apple TV: Status bleibt nicht mehr „hängen“:** Der Apple TV meldet nach Standby/Aufwachen oder WLAN-Wechseln manchmal keine Änderungen mehr, obwohl die Verbindung offen scheint – bisher half nur erneutes Koppeln. Die Verbindung wird jetzt alle 5 Minuten sauber neu aufgebaut (Kopplung bleibt gespeichert, kein kurzes „offline“ dabei). Die Ursache ist nur vermutet (am Gerät nicht nachgestellt); ob es hilft, zeigt sich im Betrieb.

## 1.29.6
- **Fix: Oberfläche reagierte nach 1.29.5 verzögert:** Die Pause gegen das Zurückspringen von Tabellen galt für jede Berührung (auch Tippen auf Schalter) und verzögerte Anzeige-Updates bis zu 3 Sekunden. Jetzt wird nur noch während eines seitlichen Wischens in einem scrollbaren Bereich (ca. 1 s) pausiert; Tippen und Schalten aktualisieren sofort. Die zuvor behobene Scrollposition bleibt erhalten.

## 1.29.5
- **Tabellen lassen sich am Handy seitlich wischen (Energie-Kostentabelle):** Die Energie-Seite zeichnet sich bei jedem Messwert neu, dadurch sprang die Tabelle beim Wischen zurück. Jetzt wird während einer Berührung bzw. 3 Sekunden danach nicht neu gezeichnet, und seitlich gescrollte Bereiche behalten ihre Position. Der Ablauf ist mit einem simulierten Neuzeichnen geprüft, nicht auf einem echten iPhone.

## 1.29.4
- **Oberfläche für Smartphone und Tablet überarbeitet:** Tablet hochkant zeigt drei Kachelspalten; Eingabefelder haben mindestens 16 px (kein automatisches Hineinzoomen auf dem iPhone); Tippflächen auf Touch-Geräten sind größer; Rand und Kopfzeile beachten die Notch (Querformat). Die untere Leiste behält ihre Scrollposition und zeigt den aktiven Eintrag. Die Geräteliste wird auf dem Handy als Kartenliste statt als abgeschnittene Tabelle dargestellt (Quelle ausgeblendet), die Kostentabelle der Energie-Seite ist enger gesetzt. Im Querformat auf dem Handy scrollt die Kopfzeile mit. In Chromium mit Handy- und Tablet-Größen geprüft, nicht auf echten Geräten.

## 1.29.3
- **Energie: Wallbox vom Netzbezug abgezogen:** Die Wallbox ist im Netzbezug enthalten. Die Kostentabelle zeigt jetzt „Netz gesamt − Wallbox = Haus“ (kWh und Kosten, je Tag gerechnet, nie unter 0). Die Kacheln im Block „Stromkosten“ zeigen den Haus-Verbrauch ohne Wallbox (Netz gesamt steht im Hinweis). Nur mit simulierten Werten geprüft.

## 1.29.2
- **Energie: Kosten des Netzbezugs:** Neuer Block „💶 Stromkosten“ mit Netzbezug (kWh) und Kosten für heute, Monat und Jahr. Die Kostentabelle ist jetzt **täglich / wöchentlich / monatlich / jährlich** filterbar und zeigt Netzbezug und Wallbox nebeneinander (kWh, Kosten, Summe). Es gilt derselbe Strompreis wie bei der Wallbox (Dialog „💶 Strompreis“, je Tag der gültige Preis). Der Netzbezug stammt aus den bestehenden Bezugswerten (Netz-Sensor nötig) und enthält auch den Wallbox-Strom, soweit er nicht aus PV kommt – die Spalten nicht addieren. Nur mit simulierten Werten geprüft.

## 1.29.1
- **Wallbox-Kosten nach Zeitraum:** Auf der Energie-Seite lassen sich kWh und Kosten der Wallbox **täglich** (30 Tage), **wöchentlich** (12 Wochen, Mo–So), **monatlich** (12 Monate) und **jährlich** als Tabelle mit Balken und Summe umschalten. Jeder Tag wird mit dem an diesem Tag gültigen Strompreis gerechnet. Die Tageswerte werden bis zu 400 Tage aufbewahrt.

## 1.29.0
- **Energie: Wallbox mit Verbrauch und Kosten:** Die Energie-Seite zeigt den Wallbox-Verbrauch in kWh (heute / 7 bzw. 30 Tage / Monat / Jahr, aus der Wallbox-Leistung mitgezählt) und die Kosten. Die Wallbox des Plugins „Tomons Wallbox“ wird automatisch erkannt, andere Leistungs-Sensoren lassen sich unter „⚙ Quellen“ wählen. Neuer Dialog **💶 Strompreis**: Preis pro kWh mit Gültigkeitsbeginn – ändert sich der Preis, wird ein neuer Eintrag ab Stichtag angelegt, frühere Tage behalten ihren Preis. Gezählt wird ab dem Update (keine nachträglichen Werte). Mit simulierten Messwerten geprüft.

## 1.28.1
- **Tasmota im Netz suchen:** Neuer Knopf „🔎 Tasmota suchen“ auf der Geräteseite sucht alle Tasmota-Geräte im Heimnetz (IP, Name, Topic, Relais, Firmware, WLAN-Stärke) und gleicht sie mit den HomeLite-Geräten ab. Gefundene Geräte lassen sich mit einem Klick „direkt verbinden“ (IP wird bei allen zugehörigen Geräten hinterlegt). Geräte mit gesetztem Web-Passwort werden als „Passwort nötig“ gelistet. Mit einem simulierten Tasmota-Gerät geprüft.

## 1.28.0
- **Tasmota direkt verbinden:** Bei MQTT-Tasmota-Geräten lässt sich unter „Gerät bearbeiten“ die IP-Adresse (optional Web-Benutzer/Passwort) eintragen. HomeLite schaltet und liest das Gerät dann direkt per HTTP (`/cm?cmnd=…`, alle 10 s, Dimmer inklusive) und braucht dafür keinen MQTT-Broker; schlägt das fehl, wird weiter MQTT benutzt. Mit „Verbindung prüfen“ wird das Gerät abgefragt, die IP wird aus der Tasmota-Discovery vorgeschlagen. Mit einem simulierten Tasmota-Gerät geprüft, nicht mit echter Hardware.

## 1.27.8
- **Apple TV:** „Pausiert“ überstimmt ein gemeldetes „aus“ nicht mehr. Der letzte Zustand „pausiert“ bleibt nach dem Ausschalten oft stehen und hielt den Status dauerhaft auf „an“ (Automationen wie „Fernsehlicht aus“ liefen nicht). Nur laufende Wiedergabe (läuft/lädt/spult) gilt weiter als „an“, auch wenn der Companion-Dienst „aus“ meldet. Mit der Statuslogik geprüft, nicht mit einem echten Apple TV.

## 1.27.7
- **Fehler behoben (Automationen):** Ein Geräte-Auslöser mit „für N Sekunden“, aber ohne Zielwert (weder „wird zu“ noch „über/unter“) hat nie ausgelöst – z. B. bei „Fernsehlicht Aus“ (Präsenz/Helligkeit für 120 s). Jetzt bedeutet das „Zustand bleibt N Sekunden unverändert“; jede Änderung startet die Zeit neu. Mit der Engine in einer Testumgebung geprüft.

## 1.27.6
- **Fehler behoben:** Die Seiten der Plugins WireGuard, BMW und Tailscale blieben leer mit der Meldung „Request with GET/HEAD method cannot have body“ (GET-Abfragen schickten einen Inhalt mit). Plugin-Versionen je 1.0.1.

## 1.27.5
- **Neues Plugin „WireGuard“ 1.0.0:** VPN-Server mit Benutzern, Rechten (Heimnetz / Internet / andere Geräte / einzelne Ziele:Port), Geräten als Zugangspunkten, Download der Client-Konfiguration, Verbindungsstatus, Sensoren und KI-Werkzeug `wireguard_status`. Rechte per iptables-Kette durchgesetzt. Schlüssel werden ohne Zusatzprogramme erzeugt.
- **Plugin „DuckDNS“ 1.1.0:** stellt Domains und öffentliche IP anderen Plugins bereit.

## 1.27.4
- **Import heißt jetzt „HA-Import“** (Oberfläche und Dokumentation).

## 1.27.3
- **README auf Englisch neu geschrieben**, mit Haftungsausschluss, Markenhinweis und Hinweis zu inoffiziellen Schnittstellen; **LICENSE-Datei (MIT)** ergänzt.
- **Import neutral benannt:** „Aus Datei importieren“ statt des bisherigen Namens; die Importdatei heißt jetzt `import/migration.json` (der frühere Dateiname wird weiterhin gelesen).
- **Plugin „Flows“ 1.0.1:** heißt nur noch „Flows“; Vergleiche mit anderen Produkten aus Oberfläche und Dokumentation entfernt.

## 1.27.2
- **Neues Plugin „BMW“ 1.0.0** (BMW CarData): Anmeldung per Gerätecode + PKCE, Live-Datenstrom (MQTT, Token-Erneuerung, automatischer Neuaufbau), tägliche REST-Stammdaten (Kontingent geschützt), Seite mit Batterie/Laden, Tank, Sicherheit, Reifen, Standort mit OSM-Karte, Service und allen Rohwerten (gruppiert, eingedeutscht), Sensoren/Binärgeräte für Automationen, KI-Werkzeug `bmw_status`. Nur lesend. Mit simulierter BMW-Schnittstelle und simuliertem Datenstrom geprüft, nicht mit einem echten BMW-Konto.

## 1.27.1
- **Tailscale Funnel wird bei der Außen-Sperre akzeptiert:** Anfragen über Funnel (Header `Tailscale-Funnel-Request` vom lokalen tailscaled) zählen nicht mehr als „außen“, die Oberfläche ist über die Funnel-Adresse erreichbar. Anfragenbegrenzung, Fehlversuch-Sperre und Meldung bei Anmeldung (jetzt mit Hinweis „über Tailscale Funnel“) gelten weiter. Neue Einstellung „Tailscale Funnel akzeptieren“ (Standard an) unter Einstellungen → Allgemein. Lokal mit simulierten Funnel-Anfragen geprüft.

## 1.27.0
- **Schutz vor Zugriffen von außen (neu, standardmäßig an):** Anfragen aus dem Internet (z. B. Tailscale Funnel, Cloudflare Tunnel, Portfreigabe) erreichen nur noch `/mcp`, `/hook`, `/trigger` und `/where.html`; Oberfläche, Anmeldung und API sind von außen nicht erreichbar („Nicht gefunden“). Dazu: 120 Anfragen/Minute je Adresse, Sperre für Scanner (30 unbekannte Pfade → 10 Minuten), Protokoll und Push bei Anmeldung von außen, Anfrage-Zeitlimit 60 s, höchstens 400 Verbindungen. Einstellbar unter Einstellungen → Allgemein (auch weitere Pfade), Notfall `HOMELITE_ALLOW_EXTERNAL=1`. Neues Modul `lib/guard.js`. **Achtung:** Wer die Oberfläche bisher über Funnel/Tunnel von außen genutzt hat, muss die Sperre ausschalten oder das Tailnet nutzen. Lokal mit simulierten Funnel-/Proxy-Anfragen geprüft.
- **Plugin „Tailscale“ 1.0.0:** Status, Geräte im Tailnet, Sensoren für gewählte Geräte, Serve-/Funnel-Prüfung mit Warnung, KI-Werkzeug `tailscale_status`. Mit einem simulierten `tailscale`-Programm geprüft, nicht mit einer echten Tailscale-Installation.

## 1.26.3
- **Batteriezustand in den Kacheln:** Geräte mit Batterie zeigen oben in der Kachel „🔋 87 %“ (ab 20 % rot) bzw. bei Geräten, die nur Stufen melden, „niedrig/mittel/voll“. Allgemein für jedes Gerät mit `battery`/`batteryState` im Zustand (Plugin-API `devices.setState`). **Tuya 1.0.2** liefert den Wert aus `battery_percentage`, `battery`, `residual_electricity`, `battery_level` bzw. `battery_state`, `va_battery`. Nur mit simulierten Daten geprüft, nicht mit echten Tuya-Geräten.

## 1.26.2
- Standard-Quelle für Software-Update und Plugin-Katalog ist wieder das GitHub-Repository `friedlro/homelite`; GitLite bleibt als wählbare Quelle möglich. README/Installation: Klon-Adresse wieder GitHub.

## 1.26.1
- **Shelly finden sich nach Router-Neustart selbst wieder:** HomeLite speichert die MAC-Adresse jedes Shelly. Gen1 melden sich per CoIoT (neue IP wird sofort übernommen); bei Ausfall (3 Fehlversuche) durchsucht HomeLite das eigene Netz (Port 80, `/shelly` liefert die MAC) und übernimmt geänderte IP-Adressen (neues Modul `lib/netfind.js`). Manuell über „🔎 IP-Adressen suchen“ im Shelly-Bereich. Lokal mit einem Test-Shelly geprüft; mit echten Geräten und Router-Neustart nicht getestet.
- **Plugin Tuya 1.0.1:** Bei Verbindungsfehler sofort Netzwerk-Scan über die Geräte-ID (eindeutiger als die MAC); eine veraltete manuelle IP wird nach 2 Fehlversuchen durch die gefundene ersetzt; Wartezeit zwischen Versuchen höchstens 60 s statt 5 Min.

## 1.26.0
- **Leapmotor ist jetzt ein Plugin** (`plugins-example/leapmotor` 1.0.0, wie zuvor Tuya): `lib/car.js`, die Python-Brücke, der Client (`lib/leapmotor`), die Seite „Leapmotor“, die Einstellungen im Kern, das Dashboard-Widget und die Modul-Schalter sind aus dem Kern entfernt. **Beim Update werden Zugangsdaten, Einstellungen und App-Zertifikate automatisch übernommen** (`lib/migrate_leapmotor.js`; Zertifikate nach `data/plugin-data/leapmotor/certs`, überlebt Plugin-Updates), das Plugin wird installiert und eingeschaltet, veraltete Kern-Dateien werden entfernt. Das Plugin bietet die Seite „Auto“ (Ladestand, Reichweite, Reifendruck, Standort + Karte, Fernbefehle), Geräte (Ladestand, Reichweite, Kilometerstand, Temperaturen, Ladeleistung, Entfernung von Zuhause; Lädt/Ladestecker/Verriegelt/Klima), die KI-Werkzeuge `get_car` und `car_command` (Entriegeln, Kofferraum und Ladestecker entriegeln gesperrt) und einen Knopf „Zertifikate laden“ (aus markoceri/leapmotor-certs). Die Automations-Aktion „Leapmotor“ bleibt und läuft über das Plugin. Neu in der Plugin-API: `api.home()` (Position der Zone „Zuhause“). Das Dashboard-Widget „Auto“ entfällt (stattdessen Geräte nutzen). Die neu angelegten Geräte haben neue IDs. Migration, Plugin-Start und Verbindung zur Leapmotor-Cloud (Anmeldung mit falschen Daten) lokal geprüft; mit echtem Konto und Fahrzeug nicht getestet.
- README geprüft: Klon-Befehl (`cd homelite`), kaputte Tabellenzeile des Plugins `duckdns`, Plugin-Tabelle ergänzt.

## 1.25.15
- **GitLite als Quelle für Software-Update und Plugins:** Standard-Quelle ist jetzt `https://gitlite.bicolor-bull.ts.net/r/homelite`. Tägliche Update-Prüfung, „Nach Update suchen“, Plugin-Update-Hinweise, ein-Klick-Plugin-Update und der Plugin-Katalog lesen Dateien über GitLite (`/raw`), das Paket selbst kommt per flachem `git clone` (neues Modul `lib/gitsrc.js`; Symlinks und Hooks aus dem Repository werden nicht ausgeführt). Adressen: `…/r/<Repo>` oder `…/r/<Repo>/tree?ref=<Zweig>&path=<Ordner>`; GitHub-Adressen funktionieren weiter, auch je Plugin über `repo` in `plugin.json`. Voraussetzung: `git` auf dem Gerät und Zugriff aufs Tailnet; private Repositories (Anmeldung) werden nicht unterstützt. Beschriftungen „GitHub“ → „Quelle“. Lokal mit Test-Repository geprüft (Katalog, Installation, Update-Hinweis, Paketprüfung), gegen den echten GitLite-Server noch nicht.

## 1.25.14
- **Sicherheit gehärtet:** Sperre nach Fehlversuchen jetzt auch für Webhook-/Auslöser-Schlüssel und Plugin-Webhooks (20 Fehler → 10 Minuten), Anmeldesperre mit Protokolleintrag und Benachrichtigung; hinter einem lokalen Reverse-Proxy zählt die echte Client-Adresse. Neuer Knopf **„Überall abmelden“**. Neue Passwörter brauchen mindestens 8 Zeichen. Zusätzliche Schutz-Header (X-Frame-Options, Permissions-Policy, COOP/CORP, HSTS hinter HTTPS), JSON-Eingaben ohne Prototyp-Schlüssel, kürzeres Zeitlimit für unvollständige Anfragen, robustere Origin-Prüfung im KI-Zugriff. Neu: `docs/SICHERHEIT.md` mit Empfehlungen und gehärteter systemd-Datei (Betrieb ohne root).
## 1.25.13
- **Firmware für die gängigen Display-Controller:** `firmware/esp32-display` baut jetzt mit einer Umgebung je Controller: `waveshare35` (Standard), `ili9341`, `cyd` (ESP32-2432S028R mit eigenem Touch-Bus und PWM-Hintergrundlicht), `ili9488`, `ili9486`, `st7796`, `st7789` (`pio run -e <Umgebung> -t upload`). Die Darstellung berechnet Kachelgrößen aus der Displaygröße (Querformat 4, Hochformat 3 Spalten), die Drehung ist einstellbar (`ROTATION`), der Touch wird je Drehung kalibriert (bei `cyd` mit eigener 3-Punkt-Kalibrierung). Neu: optionaler Taster (`BUTTON_PIN`) für Module ohne Touch, Umsetzung des `cfg`-Werts `b=` und optionales Dimmen im Bildschirmschoner (`SAVER_BACKLIGHT`), sofern das Board `TFT_BL` hat. Plugin `esp32-display` 1.1.2 (nur Anleitung). Alle Umgebungen kompilieren, sind aber noch nicht auf echter Hardware getestet.

## 1.25.12
- **Firmware-Ordner:** Die Firmware für das ESP32-Display liegt jetzt in einem eigenen Ordner `firmware/esp32-display` im Hauptverzeichnis des Repositorys statt im Plugin-Ordner (Plugin `esp32-display` 1.1.1). Sie wird dadurch bei Plugin-Installation und -Update nicht mehr mitgeladen. Dokumentation (README, Handbuch, Plugin-Anleitung, Firmware-README) angepasst; die Firmware selbst ist unverändert.

## 1.25.11
- **Firmware für das ESP32-Display:** Neues Plugin `esp32-display` 1.1.0 mit fertiger Firmware für ESP32 + Waveshare 3.5" RPi LCD (320×480, ILI9486, Touch XPT2046) als PlatformIO-Projekt im Ordner `plugins-example/esp32-display/firmware`. Zeichnet die in HomeLite angelegten Seiten und Kacheln, Schalter-Kacheln sind antippbar, Layout und Hash liegen im Flash. **Bildschirmschoner:** Nach einstellbarer Ruhezeit (Standard 120 s) schwarzer Bildschirm mit Uhrzeit und Datum (NTP, Zeitzone einstellbar), die über den Bildschirm wandern; Berührung weckt auf. Anleitung (Verdrahtung, Einrichtung, Grenzen) in `firmware/README.md`, `LIESMICH.md` des Plugins, README und Handbuch. Die Firmware kompiliert, ist aber noch nicht auf echter Hardware getestet; die Hintergrundbeleuchtung des Moduls ist nicht steuerbar (Nachtabsenkung ohne Wirkung).

## 1.25.10
- **Fertige SD-Karten-Images** für Orange Pi One (Armbian) und Raspberry Pi 2+ (Raspberry Pi OS Lite) sowie das Bauskript `images/build-image.sh`.
- **Plugin-Katalog:** Unter Einstellungen → Erweiterungen → Plugins gibt es den Bereich „Verfügbare Plugins (GitHub)“. Er listet alle Plugins aus dem Ordner `plugins-example` des HomeLite-Repositories (Name, Version, Beschreibung, Neuerungen, benötigte Rechte, Link) und installiert oder aktualisiert sie mit einem Klick. Bereits installierte Plugins sind markiert. Der Katalog wird 6 Stunden zwischengespeichert, „Katalog aktualisieren“ lädt neu. Quelle ist die Update-Adresse von HomeLite (Standard `github.com/friedlro/Homelite`).

## 1.25.9
- **Plugin-Update mit einem Klick:** Bei gefundenem Update zeigt das Plugin einen Kasten mit der neuen Version, der Änderungsbeschreibung und dem Knopf „⬆ Jetzt aktualisieren“. HomeLite lädt den Plugin-Ordner von GitHub und ersetzt ihn; Einstellungen, Geräte und Aktivierung bleiben erhalten, ein laufendes Plugin wird neu gestartet. Die Beschreibung stammt aus dem neuen Feld `changelog` der `plugin.json` (`{"1.2.0": "Text"}`); angezeigt werden alle Einträge neuer als die installierte Version. Alle Beispiel-Plugins haben jetzt einen Eintrag.

- Neues Plugin `tomons-wallbox` 1.0.0: Tomons / Inateck Mobile Wallbox (11/22 kW) über die Tomons-Cloud, inoffiziell nach Reverse-Engineering von Limo123123 (MIT). Messwerte, Kabelstatus, Ladestrom-Grenze; Start/Stopp optional und experimentell. Nicht an echter Hardware getestet.
- Neues Plugin `esp32-display` 1.0.0: Schnittstelle für ESP32 mit Display. Layout-Editor (Seiten, Kacheln), nur Änderungen werden per kompaktem MQTT-Textprotokoll gesendet (Mindestschwelle, Bündelung, Layout nur bei geändertem Hash), Tippen als Rückkanal, Nachtabsenkung, Statusanzeige. Ohne Firmware, nur mit simuliertem ESP32 getestet.

## 1.25.8
- **Update-Hinweise für Plugins:** Unter Einstellungen → Erweiterungen → Plugins zeigt jedes Plugin einen Hinweis „⬆ Update x.y.z“, sobald auf GitHub eine neuere Version liegt, plus einen Link „GitHub ↗“ zum passenden Ordner im Repository. Prüfung automatisch täglich (einmalige Benachrichtigung je neuer Version) oder per Knopf „🔄 Auf Updates prüfen“. Eigene Plugins können in `plugin.json` ein Feld `repo` setzen (`https://github.com/Besitzer/Repo` oder `…/tree/main/pfad`); ohne `repo` gilt `plugins-example/<id>` im HomeLite-Repository. Das Update selbst installierst du wie gewohnt über die Plugin-Datei.

## 1.25.7
- **Apple TV bleibt verbunden:** HomeLite findet ein gekoppeltes Apple TV jetzt auch nach einer geänderten IP-Adresse (DHCP) oder geänderten Kennung (private WLAN-Adresse) wieder – über alle bekannten Kennungen und den Gerätenamen. Die Kopplung bleibt gültig, neu koppeln ist nicht mehr nötig. Die neue Adresse wird gespeichert; der Fehlergrund erscheint in der Apple-TV-Liste.
- Plugin `tapo-kamera` 1.0.1: „socket hang up“-Meldungen behoben (neue Verbindung je Anfrage statt wiederverwendeter, von der Kamera bereits geschlossener Verbindung), Wiederholung mit wachsender Pause, Fehlermeldungen im Protokoll gedrosselt.

## 1.25.6
- **Automatisches Backup:** Ändert sich während der Sicherung eine Datei im Datenordner (Protokolle, Plugin-Daten), meldete tar „file changed as we read it“ (Exit-Code 1) und das Backup galt als fehlgeschlagen. Dieser Fall ist nicht mehr fatal; die Sicherung wird normal fertiggestellt. Die Datenbank wird weiterhin als konsistente Momentaufnahme gesichert.

## 1.25.5
- **App-Symbol repariert:** Die PNG-Symbole (Startbildschirm/Web-App, Favicon) waren durch einen Fehler beim Erzeugen weiß; sie zeigen jetzt wieder das HomeLite-Logo. Neu: eigenes Symbol für Android („maskable“). Falls das alte weiße Symbol bleibt: Web-App vom Startbildschirm entfernen und neu hinzufügen.

## 1.25.4
- **Zigbee-Werte beim Start laden:** Nach jeder (Wieder-)Verbindung mit dem MQTT-Broker fragt HomeLite die aktuellen Werte aller Zigbee2MQTT-Geräte an (`<Gerät>/get`, nur für Eigenschaften, die das Gerät auslesen kann, z. B. Lichter, Steckdosen, Thermostate, Helligkeit mancher Sensoren). Zusammen mit den gespeicherten Werten aus 1.25.3 haben Präsenz-, Helligkeits- und Kontaktsensoren sofort einen Wert.

## 1.25.3
- **Zigbee-/MQTT-Sensoren behalten ihren letzten Wert über einen Neustart:** Präsenz-, Helligkeits-, Kontakt- und Temperatursensoren, die nur bei Änderungen senden (Zigbee2MQTT), zeigten nach dem Start „leer“, bis sie sich wieder meldeten – Regeln mit Präsenz/Helligkeit griffen deshalb nicht. Der letzte Wert wird jetzt gespeichert und beim Start wiederhergestellt; die nächste echte Meldung ersetzt ihn.

## 1.25.2
- **Weniger Arbeitsspeicher:** Der Heap von HomeLite ist auf 256 MB begrenzt (eigene Vorgabe über `NODE_OPTIONS=--max-old-space-size=…` hat Vorrang), die Matter-Brücke auf 160 MB.
- Plugin `siocs-heizung` 1.2.0: **Sparmodus** – der Browser (Chromium, ca. 400–500 MB) wird nur noch für die Abfrage gestartet und danach geschlossen. Wirkt ab 120 s Abfrageintervall (empfohlen 300 s), abschaltbar in den Plugin-Einstellungen.

## 1.25.1
- **Regeln lösen beim Start nicht mehr fälschlich aus:** Der erste gemeldete Zustand eines Geräts nach Programmstart oder Verbindung (z. B. Schalter „aus“, Tuya noch nicht verbunden) zählt nicht mehr als Änderung. Echte Änderungen und Ereignisse (Taster) lösen wie bisher aus; für Aktionen beim Start gibt es den Auslöser „Systemstart“.

## 1.25.0
- **Plugin-Schnittstelle:** `HL.settings(id, {title, render})` – Plugins können eigene Einstellungsdialoge (Einstellungen → Erweiterungen → Plugins → ⚙) mitbringen.

## Plugins
- **Neu: Plugin „TP-Link Tapo Kameras“ 1.0.0** (`plugins-example/tapo-kamera`) – Tapo-/ONVIF-Kameras lokal: Bewegung, Person, Fahrzeug, Tier und Sabotage als Geräte, Standbild und Live-Ansicht (ffmpeg), Schwenken und Positionen. Nur gegen einen Nachbau getestet.
- **Neu: Plugin „Zigbee (Zigbee2MQTT)“ 1.0.0** (`plugins-example/zigbee2mqtt`) – Zigbee-Geräte über Zigbee2MQTT: automatische Geräteanlage, Anlernen/Umbenennen/Entfernen in HomeLite, Einrichtungs-Assistent für Sonoff ZBDongle-E/-P und ConBee II. Nur gegen einen Nachbau getestet.
- **Neu: Plugin „Z-Wave“ 1.0.0** (`plugins-example/zwave`) – Z-Wave-Geräte über zwave-js-server / Z-Wave JS UI, ohne Zusatzpakete. Noch nicht an echter Hardware getestet.
- `alarmzentrale` 1.1.0: **Tastenfeld** mit PIN (Sperre nach 5 Fehlversuchen) auf der Seite „Alarm"; Sensoren, Sirenen, Zeiten und PIN jetzt in den Plugin-Einstellungen.
- **Neu: Plugin „Alarmzentrale“ 1.0.0** (`plugins-example/alarmzentrale`) – zentrale Alarmanlage mit frei wählbaren Sensoren und Sirenen, Zuhause-/Abwesend-Modus, Verzögerungen, PIN, Benachrichtigung und Protokoll.

## 1.24.0
- **Neues Logo und Symbol:** Seitenleiste, Anmeldeseite, Favicon, iPhone-Home-Bildschirm-Symbol und `manifest.webmanifest` (Installation als App). Logos liegen in `assets/`. Auf GitHub: Spenden-Button am Repository (`.github/FUNDING.yml`) und Badge im README.

## 1.23.0
- **Einstellungen → Allgemein:** Abschnitt „HomeLite unterstützen“ mit Spenden-Button (PayPal, freiwillig). Dazu `siocs-heizung` 1.1.0 (Raumsolltemperatur) und `siocs-heizung` 1.0.0 (neues Plugin).

## 1.22.0
- **Tägliche Update-Prüfung:** HomeLite fragt einmal am Tag das GitHub-Repository ab (Standard-Quelle `friedlro/Homelite`), zeigt oben den Chip „⬆ Update x.y.z“ und sendet eine Benachrichtigung. Ein Klick zeigt die Neuerungen aus dem Changelog; beim Installieren erscheinen sie ebenfalls. Abschaltbar unter Software-Update, dort auch „Jetzt prüfen“.

## 1.21.1
- Plugin-Installation „Von Adresse“ (GitHub): akzeptiert jetzt auch Ordner-Adressen wie `https://github.com/friedlro/Homelite/tree/main/plugins-example/philips-hue`; bei einem Repository mit mehreren Plugins erscheint eine Liste statt eines Fehlers, Nicht-Archive werden verständlich gemeldet.

## 1.21.0
- **Neu: Plugin „Flows“ 1.0.0** – visueller Editor, ca. 35 Knoten, Ausdrücke `{{ }}`, Fehlerbehandlung mit Wiederholung, Unterflows, Verlauf, eigene Knoten, KI-Werkzeuge `flows_*`.
- Plugin-API: `api.mqtt`, `api.http` (öffentlicher Webhook `/hook/<plugin>/<token>/…`), `api.expose/use/onUse` (Plugin-zu-Plugin), `api.sun()`.

## 1.20.4 – 1.20.1 (Energie)
- Netzbezug-Spitzen je Viertelstunde mit Kurzspitzen (1.20.1/1.20.2), Rückblick über 5 Tage (1.20.4), Grenzwert-Linie.
- 1.20.3: Kacheln „springen“ beim Darüberfahren nicht mehr (Hover ohne Transform).

## 1.20.0
- **Tuya ist ein Plugin** (`tuya` 1.0.0); vorhandene Anmeldung und Geräte werden beim Update automatisch übernommen (Geräte-IDs bleiben).

## 1.19.10
- Tuya lokal im LAN (tinytuya) mit Cloud-Fallback.

## 1.19.9 / 1.19.8
- Plugin „Claude“ (Chat-Assistent über Claude-Abo / Claude Code CLI); Plugin-Berechtigung `core` (Zugriff auf Kern-Werkzeuge).

## 1.19.7 / 1.19.6
- Apple TV: Standby-Anzeige bei eingeschaltetem Gerät behoben (Statuslogik und Wiederverbindung).

## Plugins
- `systemmonitor` 1.0.0 (CPU/RAM/Temperatur/Datenträger), `claude` 1.1.0, `tuya` 1.0.0, `flows` 1.0.0.

Frühere Versionen: siehe [HANDBUCH.md](HANDBUCH.md).
