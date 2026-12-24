#!/data/data/com.termux/files/usr/bin/sh
# PocketHost-only runit entrypoints. Never infer ownership from a port or PID.
set -eu

PREFIX=/data/data/com.termux/files/usr
HOME=/data/data/com.termux/files/home
PANEL="$PREFIX/var/service/pockethost-panel"
STATE="$HOME/.local/state/pockethost"
CURL="$PREFIX/bin/curl"
SV="$PREFIX/bin/sv"

health() {
  code=$("$CURL" --noproxy '*' --connect-timeout 2 --max-time 5 \
    --silent --output /dev/null --write-out '%{http_code}' \
    http://127.0.0.1:8787/shizuku 2>/dev/null || :)
  [ "$code" = 200 ]
}

case "${1:-}" in
  run)
    root="${2:?verified PocketHost root required}"
    [ ! -L "$root" ] && [ -f "$root/package.json" ] && \
      [ -f "$root/apps/admin/node_modules/vite/bin/vite.js" ] || exit 111
    cd "$root/apps/admin"
    export HOME PREFIX
    # This process owns only PocketHost's loopback Vite server. The existing
    # Vite integration restores its Wi-Fi LAN gateway when the network returns.
    export POCKETHOST_LAN_AUTOSTART=1
    # Owner-requested H2 static Hosting on the existing trusted LAN DEV panel.
    # This only activates PocketHost-owned bounded site APIs. No site is
    # created, published, or started by enabling the feature.
    export POCKETHOST_ENABLE_OWNED_SITE_DEV=1
    export POCKETHOST_ENABLE_USER_SITES_DEV=1
    # Node source/runtime execution remains separately gated. The LAN gateway
    # cannot authorize custom Node source mutations without authentication.
    # Enable private Node Hosting only when the A8 owner already provisioned
    # a local, owner-only token. Never store the token in Git or shell argv.
    # Invalid/missing token fails closed for Node, without disabling Static.
    export POCKETHOST_ENABLE_NODE_HOSTING_DEV=0
    export POCKETHOST_ENABLE_NODE_RUNTIME_DEV=0
    export POCKETHOST_ENABLE_NODE_DEPENDENCIES_DEV=0
    export POCKETHOST_ENABLE_NODE_BUILD_DEV=0
    export POCKETHOST_ENABLE_NODE_PUBLIC_DEV=0
    unset POCKETHOST_NODE_OWNER_TOKEN
    export POCKETHOST_NODE_ACCESS_MODE=protected
    node_token_file="$STATE/node-owner-token"
    if [ -f "$node_token_file" ] && [ ! -L "$node_token_file" ] && \
      [ "$("$PREFIX/bin/stat" -c '%a' "$node_token_file" 2>/dev/null || :)" = 600 ] && \
      [ "$("$PREFIX/bin/stat" -c '%u' "$node_token_file" 2>/dev/null || :)" = "$("$PREFIX/bin/id" -u)" ]; then
      node_token=$("$PREFIX/bin/cat" "$node_token_file" 2>/dev/null || :)
      case "$node_token" in
        "" | *[!A-Za-z0-9_-]*) ;;
        *)
          if [ "${#node_token}" -ge 32 ] && [ "${#node_token}" -le 128 ]; then
            export POCKETHOST_NODE_OWNER_TOKEN="$node_token"
            export POCKETHOST_ENABLE_NODE_HOSTING_DEV=1
            export POCKETHOST_ENABLE_NODE_RUNTIME_DEV=1
            export POCKETHOST_ENABLE_NODE_DEPENDENCIES_DEV=1
            export POCKETHOST_ENABLE_NODE_BUILD_DEV=1
          fi
          ;;
      esac
      unset node_token
    fi
    # Only an explicit private host policy can opt out of token authentication.
    node_mode_file="$STATE/node-access-mode"
    if [ -e "$node_mode_file" ] || [ -L "$node_mode_file" ]; then
      if [ -f "$node_mode_file" ] && [ ! -L "$node_mode_file" ] && \
        [ "$("$PREFIX/bin/stat" -c '%a:%u:%h' "$node_mode_file" 2>/dev/null || :)" = "600:$("$PREFIX/bin/id" -u):1" ] && \
        [ "$("$PREFIX/bin/stat" -c '%s' "$node_mode_file" 2>/dev/null || :)" -le 32 ]; then
        case "$("$PREFIX/bin/cat" "$node_mode_file")" in
          trusted-lan)
            export POCKETHOST_NODE_ACCESS_MODE=trusted-lan
            export POCKETHOST_ENABLE_NODE_BACKUPS_DEV=1
            export POCKETHOST_ENABLE_NODE_HOSTING_DEV=1
            export POCKETHOST_ENABLE_NODE_RUNTIME_DEV=1
            export POCKETHOST_ENABLE_NODE_DEPENDENCIES_DEV=1
            export POCKETHOST_ENABLE_NODE_BUILD_DEV=1
            # Enable the existing user-triggered Quick Tunnel feature.
            # Starting the panel does not publish an application.
            export POCKETHOST_ENABLE_NODE_PUBLIC_DEV=1
            ;;
          protected) ;;
          *) export POCKETHOST_NODE_ACCESS_MODE=invalid ;;
        esac
      else
        export POCKETHOST_NODE_ACCESS_MODE=invalid
      fi
    fi
    # Use the explicitly selected, qualified Python guest; do not install or
    # start applications here. Missing selection keeps Python Hosting disabled.
    unset POCKETHOST_PYTHON_CONTAINER
    python_profile_file="$STATE/python-container"
    if [ -f "$python_profile_file" ] && [ ! -L "$python_profile_file" ] && \
      [ "$("$PREFIX/bin/stat" -c '%a:%u:%h' "$python_profile_file" 2>/dev/null || :)" = "600:$("$PREFIX/bin/id" -u):1" ] && \
      [ "$("$PREFIX/bin/stat" -c '%s' "$python_profile_file" 2>/dev/null || :)" -le 64 ]; then
      python_profile=$("$PREFIX/bin/cat" "$python_profile_file" 2>/dev/null || :)
      case "$python_profile" in
        [a-z]*)
          case "$python_profile" in
            *[!a-z0-9-]*) ;;
            *)
              if [ "${#python_profile}" -le 63 ]; then
                export POCKETHOST_PYTHON_CONTAINER="$python_profile"
              fi
              ;;
          esac
          ;;
      esac
      unset python_profile
    fi
    # Runit directly execs Vite; update only the verified prior PocketHost
    # owner markers to this same PID/start tick, never adopt a live outsider.
    "$PREFIX/bin/node" "$root/ops/termux/panel-owner.mjs" "$root" "$$" || exit 111
    # Request the existing Termux application wake-lock for continuous hosting.
    # A request is not proof of suspend-free operation; keep the panel available
    # on failure, and never release an application-wide lock owned by other work.
    if ! "$PREFIX/bin/termux-wake-lock"; then
      printf 'Warning: Termux wake-lock request failed; screen-off operation is not assured.\n' >&2
    fi
    exec "$PREFIX/bin/node" "$root/apps/admin/node_modules/vite/bin/vite.js" \
      --host 127.0.0.1 --port 8787 --strictPort
    ;;
  check)
    health
    ;;
  watch)
    [ "${2:?verified PocketHost root required}" = \
      "$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)" ] || exit 111
    mkdir -p "$STATE"
    failures=0
    last_restart=0
    # Initial compilation and LAN recovery must not trigger an early restart.
    sleep 50
    while :; do
      status=$("$SV" status "$PANEL" 2>/dev/null || :)
      case "$status" in
        run:*)
          if health; then
            if [ "$failures" -gt 0 ]; then
              printf '%s panel HTTP recovered\n' "$(date -Is)"
            fi
            failures=0
          else
            failures=$((failures + 1))
            now=$(date +%s)
            if [ "$failures" -ge 3 ] && [ $((now - last_restart)) -ge 120 ]; then
              # Only this fixed, registered runit service is signaled.
              # No arbitrary PID signals, process discovery, or external services.
              if "$SV" term "$PANEL" >/dev/null 2>&1; then
                printf '%s panel HTTP unhealthy; runit restart requested\n' "$(date -Is)"
                last_restart=$now
              else
                printf '%s panel HTTP unhealthy; supervised restart refused\n' "$(date -Is)"
              fi
              failures=0
            fi
          fi
          ;;
        *)
          # runit itself restarts a process that exited; do not send signals.
          failures=0
          ;;
      esac
      sleep 12
    done
    ;;
  *)
    printf 'usage: panel-service.sh {run ROOT|check|watch ROOT}\n' >&2
    exit 64
    ;;
esac
