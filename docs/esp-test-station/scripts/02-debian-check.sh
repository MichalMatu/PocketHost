#!/bin/sh
set -eu

echo "== Debian =="
cat /etc/os-release
uname -a
case "$(uname -m)" in
  aarch64|arm64) ;;
  *) echo "FAIL: expected aarch64/arm64, got $(uname -m)"; exit 1 ;;
esac

command -v git >/dev/null && git --version
command -v python3 >/dev/null && python3 --version
command -v gcc >/dev/null && gcc --version | head -n 1

if [ -n "${DISPLAY:-}" ]; then
  echo "WARN: DISPLAY is set; this station is designed for Debian without GUI."
fi

echo "PASS: Debian userland is ready for toolchain installation."
