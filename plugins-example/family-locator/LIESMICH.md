# Family Locator (Plugin)

Familienortung für HomeLite mit der kostenlosen App **OwnTracks** (iPhone und Android).

- **Karte** (Seite „Familie“): alle Personen mit Ort, Tempo, Akku und Status (fährt, geht, steht, kein Empfang, Akku leer).
- **Fahrten:** Start, Ende, Strecke, Dauer, Durchschnitts- und Höchsttempo; Klick zeigt die Route auf der Karte. Standard: 90 Tage aufbewahrt. Optional Straßennamen über Nominatim (aus, solange nicht eingeschaltet; der Dienst erhält nur Koordinaten).
- **Zonen und Meldungen:** Positionen und Ankunfts-/Verlassen-Ereignisse gehen an die HomeLite-Anwesenheit (Zonen, „Zuhause“, bestehende Karte, Automationen).
- **Sensoren pro Person:** „<Name> Akku“, „<Name> Status“, „<Name> Tempo“, „<Name> fährt“ – nutzbar in Automationen, Verlauf und KI-Zugriff.
- **Funkloch:** OwnTracks puffert Positionen ohne Netz und liefert sie nach. Ohne Meldung gilt „kein Empfang“; war der Akku zuletzt fast leer, „Akku leer“.
- **Verschlüsselung:** OwnTracks-Nachrichten werden mit einem gemeinsamen Schlüssel verschlüsselt (libsodium, XSalsa20-Poly1305) und erst in HomeLite entschlüsselt.
- **Live-Modus** (nur MQTT): fordert 5 Minuten lang alle 10 Sekunden den Standort an.
- **Unfall-Abfrage** (optional): erkennt starkes Abbremsen aus hoher Geschwindigkeit mit anschließendem Stillstand, fragt per Nachricht nach und meldet bei ausbleibender Antwort die Position. **Ersetzt keinen Notruf (112)**, kann Fehlalarme auslösen und braucht GPS-Meldungen im Abstand von höchstens 15 Sekunden (OwnTracks-Modus „Bewegung“ mit kurzem Intervall).
- **KI-Werkzeuge:** `familie_status`, `familie_fahrten` (nur lesend).

## Einrichtung

1. Plugin installieren (Einstellungen → Erweiterungen → Plugins → Datei wählen) und aktivieren.
2. In den Plugin-Einstellungen: **Personen** (`RF=Roland`, eine Zeile pro Person; Kennung = Tracker-ID in OwnTracks), **Verschlüsselungsschlüssel**, und für die Weiterleitung den **Geofence-Schlüssel** aus den Anwesenheits-Einstellungen.
3. OwnTracks auf jedem Handy:
   - **HTTP-Modus:** URL = Adresse, die auf der Seite „Familie“ unter „Einrichtung“ steht (enthält ein Geheimnis).
   - **MQTT-Modus:** HomeLite-Broker eintragen, in den Plugin-Einstellungen „Über MQTT empfangen“ einschalten.
   - Tracker-ID setzen, gleichen Verschlüsselungsschlüssel eintragen, Standortzugriff „Immer“, Modus „Bewegung“.
4. Zonen in HomeLite anlegen (Anwesenheit). Zonen aus OwnTracks („Regionen“) mit gleichem Namen lösen Ankunft/Verlassen aus.

## Von außen erreichbar machen

Die Handys müssen HomeLite unterwegs erreichen, z. B. über Tailscale (Funnel nur für `/hook`, siehe Tailscale-Plugin) oder einen anderen sicheren Zugang. Mit Verschlüsselung sind die Positionen auf dem Weg geschützt.

## Hinweise

- Plugins laufen mit allen Rechten im HomeLite-Prozess; der Geofence-Schlüssel liegt in den Plugin-Einstellungen.
- Straßengenaue Routen (Abgleich auf das Straßennetz) sind nicht enthalten; die Strecke folgt den GPS-Punkten.
- Enthält `nacl.js` aus TweetNaCl.js (gemeinfrei, siehe `NACL-LICENSE`).
