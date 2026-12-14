---
status: active
owner: core
last_reviewed: 2026-12-13
purpose: Clean installation of PocketHost from a new official Termux instance
---

# Clean Termux installation

After the package preparation below, use the installer command in the [root README](../README.md) on a **fresh official Termux** Android installation. It installs required Termux and npm dependencies, creates `~/Projects/PocketHost-Standalone`, then uses the same guarded ownership markers and two panel runit service contracts as the existing A8 prototype. The A8-specific `cold-bootstrap-a8.mjs` and its live checkout are **not** invoked.

> **Current acceptance: FRESH_INSTALL_INCOMPLETE (FR-04D3, OPEN).** The qualified FR-04D3 candidate is deployed on A8, but the official main installer is not yet a complete out-of-box baseline. Required packages and actual runtime compatibility (including ttyd and OpenSSL) must be prepared and verified automatically during the normal install flow; the existing A8 repair does not close this gap. See [FR-04D3 acceptance contract](FRESH_INSTALL_ACCEPTANCE.md#fr-04d3--complete-fresh-install--required-runtime-readiness). Do not treat the manual recovery instructions below as the target product workflow.

## Fresh Termux package preparation

On a newly installed, disposable Termux environment, run `apt update && apt full-upgrade -y` before installing PocketHost. The FR-04 first attempt failed at `curl` startup with a reported missing SSL symbol, consistent with a possible base-library mismatch. Full package upgrade restored curl startup (8.24.0); the exact original missing symbol was not captured. Use `apt` directly for this recovery because `pkg` can depend on `curl`.

If prompted about `openssl.cnf`, choose the package maintainer's configuration (`Y`) only on the fresh uncustomized installation. The package upgrade itself is separate from the configuration-file choice. Review other prompts individually; do not overwrite existing custom configurations blindly.

After a successful upgrade, check `curl --version` (install `curl` with `apt install -y curl` if it is not installed). Retry the README installer only after `curl` works and no partial PocketHost checkout or service exists. If an upgrade fails, preserve the error and diagnose it rather than repeating the installer or deleting state.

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

## After installation

Open `http://127.0.0.1:8787/` in the Android browser. To access it from another device, explicitly enable the **private** LAN interface in Settings → Network access and open the URL displayed there. The bundled Agent is prepared but not configured; connect the GitHub account before pairing a new private execution repository. Keep the no-login admin interface off the public Internet.

This installer is **not an updater**. To upgrade an installed panel, first verify the currently live SHA and use a separately designed guarded update path. The older A8 `fast-flow.mjs` is device/checkout-specific and is not a generic standalone updater.

On a new Android device, a real fresh-install acceptance test (dependencies, runit adoption, UI and LAN behavior) must be completed separately. Source/unit QA on the existing A8 does not equal that physical acceptance.
