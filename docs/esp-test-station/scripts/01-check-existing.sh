#!/data/data/com.termux/files/usr/bin/sh
set -eu

echo "== Termux =="
uname -a
command -v git >/dev/null && git --version
command -v python3 >/dev/null && python3 --version || command -v python >/dev/null && python --version

echo "== PocketHost panel =="
curl -fsS -o /dev/null -w "panel http=%{http_code}\n" http://127.0.0.1:8787/

echo "== Storage =="
df -h "$HOME" | tail -n 1

echo "PASS: existing S22 base responds. Local Agent status task still must return done/exit_code=0."
