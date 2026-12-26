#!/data/data/com.termux/files/usr/bin/sh
set -eu

command -v termux-usb >/dev/null || { echo "FAIL: termux-usb missing. Install termux-api and Termux:API app."; exit 1; }
command -v nrflash >/dev/null || { echo "FAIL: nrflash missing. Run: pip install nrflash"; exit 1; }

echo "Connect exactly one ESP32-S3 board and accept the Android USB permission prompt."
nrflash probe --chip esp32s3
echo "PASS: probe completed. Record VID/PID and board identity in CHECKLIST.md."
