#!/bin/sh
# Baut die Firmware für das Guition ESP32-4848S040C_I und legt die Dateien für den Browser-Installer ab:
#   homelite-panel-guition4848-installer.bin  komplettes Image (Bootloader + Partitionen + Firmware), ab Adresse 0 flashen
#   homelite-panel-guition4848-update.bin     nur die Firmware, für "Firmware-Update" auf der Web-Admin-Seite
# Ohne include/config.h bauen (config.h würde WLAN-Daten in das Image einbrennen)!
set -e
cd "$(dirname "$0")/.."
[ -f include/config.h ] && { echo "include/config.h entfernen oder umbenennen, sonst landen Ihre Zugangsdaten im Image"; exit 1; }
pio run -e guition4848
B=.pio/build/guition4848
PKG=$(python3 - <<'PY'
import os;print(os.path.expanduser("~/.platformio/packages"))
PY
)
python3 "$PKG/tool-esptoolpy/esptool.py" --chip esp32s3 merge_bin -o installer/homelite-panel-guition4848-installer.bin \
  --flash_mode keep --flash_freq keep --flash_size keep \
  0x0 $B/bootloader.bin 0x8000 $B/partitions.bin 0xe000 "$PKG/framework-arduinoespressif32/tools/partitions/boot_app0.bin" 0x10000 $B/firmware.bin
cp $B/firmware.bin installer/homelite-panel-guition4848-update.bin
ls -l installer/*.bin
