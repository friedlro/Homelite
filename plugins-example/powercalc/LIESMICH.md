# Powercalc für HomeLite

Berechnet den Stromverbrauch von Geräten, die ihn nicht selbst messen – nach dem Vorbild von [Powercalc für Home Assistant](https://github.com/bramstroker/homeassistant-powercalc). Das Plugin läuft eigenständig und meldet die berechneten Geräte dem **Energie-Dashboard** (Voraussetzung: HomeLite 1.36.7 oder neuer).

## So geht's
1. Seite **Powercalc** → „➕ Gerät“. Quellgerät wählen (die Lampe, Steckdose …), dessen Zustand (an/aus, Helligkeit) die Leistung bestimmt.
2. Strategie wählen und Werte eintragen (siehe unten) – oder „📚 Aus Bibliothek“: Gerät suchen (z. B. „hue lct001“) und das Profil übernehmen.
3. Speichern. Es entstehen drei Sensoren: **<Name> (berechnet)** in W, **<Name> Energie** (kWh gesamt) und **<Name> Energie heute**. Das Gerät erscheint im Energie-Dashboard unter „Einzelverbraucher“, mit „≈“ als Hinweis auf „berechnet“.

## Strategien
| Strategie | Berechnung |
|---|---|
| Fest | eingeschaltet = feste Leistung, ausgeschaltet = Standby |
| Linear | Leistung folgt einem Wert des Quellgeräts (Standard `brightness`, 0–100 %): entweder Min/Max oder Kalibrierpunkte „Wert → Watt“ mit geraden Stücken dazwischen |
| Mehrfachschalter | Summe der Leistungen aller eingeschalteten Geräte der Liste (Mehrfachsteckdose, Lichtgruppe) |
| Erweitert (JSON) | Kombination: die Leistungen der `parts` werden addiert |

Dazu kommen **Standby-Leistung** (wenn das Gerät aus ist), **Faktor** (z. B. 2 bei zwei gleichen Geräten) und je Gerät „Im Energie-Dashboard anzeigen“. Meldet das Quellgerät „offline“, zählt es als 0 W.

Als „an“ gilt ein Gerät mit Zustand an; Sensoren ohne an/aus gelten bei einem Wert über 0 als an.

## Gruppen
Eine Gruppe fasst mehrere Geräte (Raum, Etage …) als Summe in eigenen Sensoren zusammen. Im Dashboard werden nur die Einzelgeräte gezählt, nie die Gruppe (keine Doppelzählung).

## Bibliothek
Die Profile stammen aus der Powercalc-Bibliothek (über 800 Geräte, wird bei Bedarf von GitHub geladen, der Server braucht Internet). Übernommen werden Fest, Linear und LUT (Lampen: die Kennlinie über der Helligkeit; Farbe und Farbtemperatur werden gemittelt, weil HomeLite sie nicht im Zustand führt). Andere Strategien werden vereinfacht oder gemeldet; ein Hinweis erscheint nach dem Übernehmen.

## Genauigkeit und Grenzen
- Die Werte sind Schätzungen. Je besser die Kalibrierung (Messung mit einer Messsteckdose), desto besser das Ergebnis.
- Energie wird aus der Leistung über die Zeit gerechnet (alle 10 s, Einstellung „Aktualisierung“) und bei Änderungen des Quellgeräts sofort nachgeführt. Fällt HomeLite aus, wird die Lücke nicht aufgefüllt (Lücken über 2 Minuten werden gekappt).
- Der Dashboard-Verlauf zählt die berechnete Leistung ab dem Zeitpunkt der Einrichtung.
- Der Strompreis in den Einstellungen dient nur der Kostenanzeige auf dieser Seite; das Dashboard rechnet mit seinem eigenen Tarif.

## KI-Zugriff
Werkzeug `powercalc_status`: Geräte mit Leistung und Energie.
