#!/data/data/com.termux/files/usr/bin/sh
# PocketHost clean-install entrypoint for official Termux. Run as the Termux user.
# This is intentionally NOT an upgrade or migration tool.
set -eu
EXPECTED_PREFIX='/data/data/com.termux/files/usr'
EXPECTED_HOME='/data/data/com.termux/files/home'
ROOT="$EXPECTED_HOME/Projects/PocketHost-Standalone"
STATE="$EXPECTED_HOME/.local/state/pockethost"
SVDIR="$EXPECTED_PREFIX/var/service"
ORIGIN="https://github.com/MichalMatu/PocketHost.git"
REF="${POCKETHOST_REF:-main}"
EXPECTED_SHA="${POCKETHOST_EXPECTED_SHA-}"
fail() { printf "PocketHost installation refused: %s\n" "$*" >&2; exit 1; }
retry() {
  attempts=0
  until "$@"; do
    attempts=$((attempts + 1))
    [ "$attempts" -lt 3 ] || return 1
    printf "Retrying (%s/3): %s\n" "$attempts" "$*" >&2
    sleep 5
  done
}
[ "$#" -eq 0 ] || fail "usage: sh install.sh (set POCKETHOST_REF for a release tag)"
[ "${PREFIX:-}" = "$EXPECTED_PREFIX" ] && [ "${HOME:-}" = "$EXPECTED_HOME" ] || fail "official Termux installation required"
[ "$(id -u)" -ne 0 ] || fail "do not install as root"
command -v apt-get >/dev/null 2>&1 || fail "Termux APT manager is missing"
case "$REF" in
  main | v[0-9]*.[0-9]*.[0-9]*) ;;
  *) fail "ref must be main or an explicit vX.Y.Z release tag" ;;
esac
# An explicit source pin must be valid before any package or service action.
if [ -n "${POCKETHOST_EXPECTED_SHA+x}" ]; then
  case "$EXPECTED_SHA" in *[!a-f0-9]* | "") fail "expected source commit must be a full lowercase SHA" ;; esac
  [ "${#EXPECTED_SHA}" -eq 40 ] || fail "expected source commit must be a full lowercase SHA"
fi
# All ownership/foreign-service checks happen before package installation.
[ ! -e "$ROOT" ] && [ ! -L "$ROOT" ] || fail "checkout exists; refusing to overwrite or upgrade"
[ ! -e "$SVDIR/pockethost-panel" ] && [ ! -L "$SVDIR/pockethost-panel" ] || fail "PocketHost panel service already registered"
[ ! -e "$SVDIR/pockethost-panel-watch" ] && [ ! -L "$SVDIR/pockethost-panel-watch" ] || fail "PocketHost watchdog already registered"
[ ! -e "$SVDIR/pockethost-local-agent" ] && [ ! -L "$SVDIR/pockethost-local-agent" ] || fail "PocketHost Agent already registered"
[ ! -e "$STATE/local-agent" ] && [ ! -L "$STATE/local-agent" ] || fail "PocketHost Agent state already exists"
[ ! -e "$STATE/panel-owner.json" ] && [ ! -L "$STATE/panel-owner.json" ] || fail "PocketHost owner state already exists"
[ ! -e "$STATE/lan-gateway.json" ] && [ ! -L "$STATE/lan-gateway.json" ] || fail "PocketHost LAN state already exists"
[ ! -e "$STATE/stage-pockethost-panel" ] && [ ! -L "$STATE/stage-pockethost-panel" ] || fail "stale panel stage requires inspection"
[ ! -e "$STATE/stage-pockethost-panel-watch" ] && [ ! -L "$STATE/stage-pockethost-panel-watch" ] || fail "stale watchdog stage requires inspection"
[ ! -e "$STATE/python-profile" ] && [ ! -L "$STATE/python-profile" ] || fail "existing Python profile requires inspection"
[ ! -e "$STATE/python-container" ] && [ ! -L "$STATE/python-container" ] || fail "existing Python selection requires inspection"
printf "Requesting Termux wake-lock for continuous hosting...\n"
if ! "$EXPECTED_PREFIX/bin/termux-wake-lock"; then
  printf "Warning: Termux wake-lock request failed; screen-off operation is not assured.\n" >&2
fi
printf "Refreshing signed Termux package indexes...\n"
retry "$EXPECTED_PREFIX/bin/apt-get" -o APT::Update::Error-Mode=any update || fail "package index refresh incomplete"
printf "Installing PocketHost bootstrap prerequisites...\n"
# On a fresh Termux only, request the current OpenSSL and libc++ packages
# explicitly so the native solver resolves compatibility dependencies with
# the base tools. A fresh bootstrap can otherwise pair a current Node.js
# binary with an older libc++ that lacks symbols it references.
retry "$EXPECTED_PREFIX/bin/apt-get" --no-remove -y -o Dpkg::Options::=--force-confnew install git curl nodejs python termux-services python-pip openssl libc++ || fail "bootstrap package installation incomplete; inspect APT output"
for binary in git node npm python3 pip sv sv-enable service-daemon curl; do
  command -v "$binary" >/dev/null 2>&1 || fail "missing required executable: $binary"
done
node --version >/dev/null 2>&1 || fail "Node.js does not start; inspect libc++ compatibility"
npm --version >/dev/null 2>&1 || fail "npm does not start; inspect Node.js compatibility"
node -e "if (Number(process.versions.node.split('.')[0]) < 22) process.exit(1)" || fail "Node.js 22+ is required"
[ -d "$EXPECTED_HOME/Projects" ] && [ ! -L "$EXPECTED_HOME/Projects" ] || mkdir -p "$EXPECTED_HOME/Projects"
[ ! -L "$EXPECTED_HOME/Projects" ] || fail "unsafe Projects symlink"
printf "Cloning PocketHost source (%s)...\n" "$REF"
clone_source() {
  rm -rf "$ROOT.partial"
  "$EXPECTED_PREFIX/bin/git" clone --depth 1 --branch "$REF" --single-branch "$ORIGIN" "$ROOT.partial" && mv "$ROOT.partial" "$ROOT"
}
retry clone_source || fail "source clone incomplete; inspect network and checkout state"
[ "$("$EXPECTED_PREFIX/bin/git" -C "$ROOT" remote get-url origin)" = "$ORIGIN" ] || fail "unexpected origin"
SHA=$("$EXPECTED_PREFIX/bin/git" -C "$ROOT" rev-parse HEAD)
case "$SHA" in *[!a-f0-9]* | "") fail "invalid source commit" ;; esac
[ "${#SHA}" -eq 40 ] || fail "source commit must be a full SHA"
[ -z "$EXPECTED_SHA" ] || [ "$SHA" = "$EXPECTED_SHA" ] || fail "cloned source differs from expected commit; inspect checkout before retry"
printf "Installing pinned npm dependencies...\n"
retry sh -c 'cd "$1" && npm ci --ignore-scripts --no-audit --no-fund' sh "$ROOT" || fail "npm dependencies incomplete; inspect network"
retry sh -c 'cd "$1" && npm ci --ignore-scripts --no-audit --no-fund' sh "$ROOT/apps/admin" || fail "admin npm dependencies incomplete; inspect network"
# Resolve standard tools from the same source contract used by Packages.
# Before service registration/daemon startup; do not activate network tools.
printf "Preparing verified standard Termux tools...\n"
(cd "$ROOT" && "$EXPECTED_PREFIX/bin/node" --input-type=module -e '
  import { planStandardHostTools, prepareStandardHostTools } from "./src/modules/host/hosting-host-prerequisites.ts";
  const plan = await planStandardHostTools();
  await prepareStandardHostTools(plan);
') || fail "standard package installation incomplete; inspect package plan and runtime readiness"
# Bootstrap the two panel services and prepare the disabled bundled Agent. Never restart other services.
export PREFIX="$EXPECTED_PREFIX" HOME="$EXPECTED_HOME" SVDIR
[ -d "$SVDIR" ] && [ ! -L "$SVDIR" ] || fail "runit service directory unavailable"
DAEMON_PID="$EXPECTED_PREFIX/var/run/service-daemon.pid"
if [ -f "$DAEMON_PID" ] && kill -0 "$(cat "$DAEMON_PID")" 2>/dev/null; then
  : # Existing runsvdir remains untouched.
else
  # Starting an absent global daemon could activate other enabled services.
  for svc in "$SVDIR"/*; do
    [ -e "$svc" ] || [ -L "$svc" ] || continue
    [ -d "$svc" ] && [ -f "$svc/down" ] || fail "runit has existing enabled/unknown services; start it manually before installing"
  done
  "$EXPECTED_PREFIX/bin/service-daemon" start
fi
mkdir -p "$STATE"
if [ ! -e "$STATE/node-owner-token" ]; then
  (umask 077; "$EXPECTED_PREFIX/bin/openssl" rand -hex 32 > "$STATE/node-owner-token")
  chmod 600 "$STATE/node-owner-token"
fi
printf "Bootstrapping owned panel services...\n"
(cd "$ROOT" && "$EXPECTED_PREFIX/bin/node" ops/termux/cold-bootstrap-standalone.mjs "$SHA")
LAN_IP=""
if command -v ip >/dev/null 2>&1; then
  LAN_IP=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1)
fi
if [ -z "$LAN_IP" ] && command -v ifconfig >/dev/null 2>&1; then
  LAN_IP=$(ifconfig 2>/dev/null | sed -n 's/.*inet \(192\.168\.[0-9.]*\).*/\1/p;s/.*inet \(10\.[0-9.]*\).*/\1/p;s/.*inet \(172\.[0-9.]*\).*/\1/p' | head -n 1)
fi
printf "\nPocketHost installed successfully.\n"
printf "Panel health: verified (HTTP 200). Standard tools: verified. Local Agent: ready to configure.\n"
printf "Source: %s\n\n" "$SHA"
printf "Open the panel on this phone:\n  http://127.0.0.1:8787/\n\n"
if [ -n "$LAN_IP" ]; then
  printf "Open the panel from another device on your private LAN:\n  http://%s:18878/\n" "$LAN_IP"
  printf "LAN access requires the owner login. Manage it in Settings > Network access.\n\n"
else
  printf "LAN: open the panel address shown in Settings > Network access on a trusted private network; owner login is required.\n\n"
fi
printf "Next: create the owner account, connect GitHub, then configure Local Agent.\n"
printf "This installer does not configure Android Termux:Boot or expose any public endpoint.\n"
