#!/data/data/com.termux/files/usr/bin/sh
set -eu

if [ "$#" -eq 0 ]; then
  echo "Usage: $0 OFFSET:FILE [OFFSET:FILE ...]" >&2
  echo "Example: $0 0x0:bootloader.bin 0x8000:partitions.bin 0x10000:app.bin" >&2
  exit 2
fi

for pair in "$@"; do
  case "$pair" in
    0x*:*) ;;
    *) echo "FAIL: expected OFFSET:FILE, got: $pair" >&2; exit 2 ;;
  esac
  file=${pair#*:}
  [ -f "$file" ] || { echo "FAIL: missing file: $file" >&2; exit 1; }
  echo "$pair"
  sha256sum "$file"
done

echo "No full-chip erase command is used or available in this no-root path."
if [ "${CONFIRM_FLASH:-}" != "YES" ]; then
  echo "PLAN ONLY: set CONFIRM_FLASH=YES after checking board identity, offsets and checksums."
  exit 0
fi

command -v nrflash >/dev/null || { echo "FAIL: nrflash missing"; exit 1; }
nrflash write --chip esp32s3 --verify "$@"
echo "PASS: write and verify completed. Record boot log in CHECKLIST.md."
