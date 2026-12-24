---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Clean installation of PocketHost from a new official Termux instance
---

# Clean Termux installation

Use the single installer command in the [root README](../README.md) on a **fresh official Termux** Android installation. It installs required Termux and npm dependencies, creates `~/Projects/PocketHost-Standalone`, then uses the same guarded ownership markers and two panel runit service contracts as the existing A8 prototype. The A8-specific `cold-bootstrap-a8.mjs` and its live checkout are **not** invoked.

> **Current acceptance: FRESH_INSTALL_INCOMPLETE (FR-04D3-PHYSICAL, DEFERRED_BY_OWNER).** Standard dependency preparation and the actual ttyd HTTP/WebSocket probe are implemented and qualified incrementally on A8. A full run on a genuinely clean official Termux base remains unverified. See [FR-04D3 acceptance contract](FRESH_INSTALL_ACCEPTANCE.md#fr-04d3--complete-fresh-install--required-runtime-readiness). Do not use manual recovery as the target normal workflow.

## Fresh Termux package preparation

The README command refreshes signed indexes, requests `curl` and current `openssl` via native APT without removals, and checks that curl starts before retrieving the installer. The installer then prepares base tools, shared standard dependencies and the dedicated hosting runtime. A general `apt full-upgrade` is not part of this normal command. This fresh-only path may update necessary base dependencies; never run it as an updater on an existing host.

If a fresh base still reports a missing SSL symbol, stop and inspect the exact solver/ABI compatibility transition. During the historical FR-04 attempt, a full upgrade restored curl 8.24.0, but the original symbol was not captured; that is recovery evidence, not a routine requirement or authorization for broad upgrades. Use APT directly because `pkg` can depend on curl. Review configuration prompts individually; never overwrite existing customized configuration blindly.

For standard tools, a confirmed download-only 404 may trigger one strict signed-index refresh, followed by download retry only if the reviewed exact new-only plan remains unchanged. A changed plan, other download error, partial/unconfirmed apply or executable failure stops the operation. Do not retry an uncertain dpkg mutation or delete partial state.

If package downloads fail with `Unable to fetch some archives`, use `termux-change-repo` to choose another trusted Termux mirror, then run `apt update`. In FR-04, `mirror.accum.se` worked and the standard installer completed after the mirror change. Do not change mirrors unnecessarily or bypass package signature verification. Inspect partial checkout/service state before retrying.

During `Bootstrapping owned panel services...`, the activation step has a 155-second timeout and may produce no intermediate output. Do not launch a second installer while it is running. Look for the final JSON `PASS` and local HTTP URL; if it fails, retain the exact stage and reason for diagnosis.

## Installation constraints

- Require official app-private `HOME` and `PREFIX`, non-root UID and Node.js 22 or newer.
- Refuse an existing standalone checkout, PocketHost service registration, live owner/gateway markers or leftover stage directories _before_ installing packages.
- Clone `main` by default, or opt in to a published `POCKETHOST_REF=vX.Y.Z` tag. Never use an unverified remote URL. Keep the original Git origin.
- Use both committed npm lockfiles (root and admin), with lifecycle scripts disabled. npm is the only supported package manager for the panel.
- Use the standard Termux `termux-services` daemon. If it is absent and there are other enabled/unknown service directories, stop rather than risk starting them. Do not restart a running daemon.
- Create `pockethost-panel` and `pockethost-panel-watch`, and prepare the bundled `pockethost-local-agent` in a disabled, unconfigured state; check the loopback HTTP endpoint and owned PID/source markers. A failed bootstrap remains in a guarded incomplete state that needs manual inspection, **not** an automatic destructive rollback.
- No public network changes, SSH/tunnel reconfiguration, Local Agent pairing or activation, customer-data import, reboot or Termux:Boot setup.

The bundled Local Agent is prepared from the same checkout without an extra source download. Configure a new private transport later. No old Agent state is adopted. The new configuration uses the upstream safe retention of 50 confirmed local terminal result payloads; UNKNOWN and unconfirmed results are preserved.

## Verified source installation

For a release-qualification or clean-device comparison, select and record the **intended public source commit**, the branch or published tag, the independently verified installer script revision and its SHA-256 digest **before** starting. A checked private A8 development commit is not necessarily a selectable public release. The normal README command remains available for an unpinned fresh install, but it does not establish exact source reproduction.

After the fresh Termux base-package preparation, substitute the verified release tuple (the placeholders below are not an executable install command). Download the script from its immutable commit URL instead of piping mutable main directly to the shell; verify its digest and supply the expected cloned commit:

```sh
BOOTSTRAP_SHA='<verified public installer commit>'
INSTALLER_SHA256='<verified lowercase SHA-256>'
SOURCE_REF='<main or verified vX.Y.Z tag>'
SOURCE_SHA='<verified 40-character source commit>'
tmp="$(mktemp)"
curl -fsSL "https://raw.githubusercontent.com/MichalMatu/PocketHost/${BOOTSTRAP_SHA}/install.sh" -o "$tmp" &&
  printf '%s  %s\n' "$INSTALLER_SHA256" "$tmp" | sha256sum -c - &&
  POCKETHOST_REF="$SOURCE_REF" POCKETHOST_EXPECTED_SHA="$SOURCE_SHA" sh "$tmp"
```

With explicitly supplied `POCKETHOST_EXPECTED_SHA`, a malformed or empty pin fails before package actions. A valid but mismatched cloned commit fails before npm and checkout code run. The fresh bootstrap packages may already have been prepared and the inspected checkout left in place; do not blindly retry, delete, bypass the pin or start another installer. The installer does not silently select a different source. Record final installed commit, guarded owner marker, loopback and LAN checks, and agent binding after its separate activation. This verifies source identity, not transitive package reproducibility, physical Android behavior or a migration.

## After installation

Open `http://127.0.0.1:8787/` in the Android browser. To access it from another device, explicitly enable the **private** LAN interface in Settings → Network access and open the URL displayed there. The bundled Agent is prepared but not configured; connect the GitHub account before pairing a new private execution repository. Keep the no-login admin interface off the public Internet.

This installer is **not an updater**. To upgrade an installed panel, first verify the currently live SHA and use a separately designed guarded update path. The older A8 `fast-flow.mjs` is device/checkout-specific and is not a generic standalone updater.

On a new Android device, a real fresh-install acceptance test (dependencies, runit adoption, UI and LAN behavior) must be completed separately. Source/unit QA on the existing A8 does not equal that physical acceptance.
