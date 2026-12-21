#!/usr/bin/env python3
"""Erzeugt src/icons.h (Symbole als 8-Bit-Transparenzmasken 28x28) und ../../plugins-example/esp32-display/icons.json aus den Tabler-Icons.
Aufruf:  npm i @tabler/icons && pip install cairosvg pillow && python3 tools/gen_icons.py <Pfad zu node_modules/@tabler/icons/icons/outline>
Die Kennung (id) entspricht dem Symbolnamen und wird vom Plugin an die Firmware geschickt (T|tid|art|name|einheit|symbol)."""
import io, json, os, sys
import cairosvg
from PIL import Image

PX = 28
ICONS = [  # (id, Anzeigename)
 ("bulb", "Licht"), ("lamp", "Lampe"), ("plug", "Steckdose"), ("power", "Ein/Aus"), ("thermometer", "Temperatur"),
 ("droplet", "Feuchte"), ("wind", "Luft / Wind"), ("sun", "Sonne"), ("moon", "Nacht"), ("bolt", "Strom"),
 ("battery-3", "Akku"), ("car", "Auto"), ("home", "Haus"), ("window", "Fenster"), ("door", "Tür"),
 ("layout-rows", "Jalousie"), ("flame", "Heizung"), ("snowflake", "Kälte"), ("propeller", "Lüfter"), ("device-tv", "Fernseher"),
 ("radio", "Radio"), ("music", "Musik"), ("run", "Bewegung"), ("lock", "Schloss zu"), ("lock-open", "Schloss offen"),
 ("charging-pile", "Wallbox"), ("chart-bar", "Diagramm"), ("cloud", "Wolke"), ("cloud-rain", "Regen"), ("wifi", "WLAN"),
 ("camera", "Kamera"), ("bell", "Klingel"), ("shield", "Alarm"), ("bed", "Bett"), ("sofa", "Sofa"),
 ("bath", "Bad"), ("tools-kitchen-2", "Küche"), ("coffee", "Kaffee"), ("wash-machine", "Waschmaschine"), ("gauge", "Messwert"),
 ("plant", "Pflanze"), ("fridge", "Kühlschrank"), ("umbrella", "Regenschirm"), ("air-conditioning", "Klimaanlage"), ("device-speaker", "Lautsprecher"),
]
src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
ok = []
data = []
for name, label in ICONS:
    p = os.path.join(src, name + ".svg")
    if not os.path.exists(p):
        print("fehlt:", name); continue
    svg = open(p, encoding="utf-8").read().replace("currentColor", "#000000")
    png = cairosvg.svg2png(bytestring=svg.encode(), output_width=PX, output_height=PX)
    a = Image.open(io.BytesIO(png)).convert("RGBA").split()[3]
    data.append(list(a.tobytes())); ok.append((name, label))
with open(os.path.join(here, "..", "src", "icons.h"), "w", encoding="utf-8") as f:
    f.write("#pragma once\n// Erzeugt von tools/gen_icons.py aus den Tabler-Icons (MIT-Lizenz, https://tabler.io/icons). Nicht von Hand ändern.\n#include <Arduino.h>\n")
    f.write("#define ICON_PX %d\n#define ICON_COUNT %d\n" % (PX, len(ok)))
    f.write("static const char* const ICON_NAMES[ICON_COUNT] = {%s};\n" % ",".join('"%s"' % n for n, _ in ok))
    f.write("static const uint8_t ICON_DATA[ICON_COUNT][ICON_PX * ICON_PX] PROGMEM = {\n")
    for d in data:
        f.write("{" + ",".join(str(v) for v in d) + "},\n")
    f.write("};\n")
js = os.path.join(here, "..", "..", "..", "plugins-example", "esp32-display", "icons.json")
json.dump([{"id": n, "label": l} for n, l in ok], open(js, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(ok), "Symbole,", os.path.getsize(os.path.join(here, "..", "src", "icons.h")) // 1024, "KB")
