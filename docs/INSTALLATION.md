---
status: active
owner: core
last_reviewed: 2026-12-25
purpose: Clean installation of PocketHost from a new official Termux instance
---

# Clean Termux installation

## Before installing

Install Termux from **F-Droid** or the official **GitHub releases**, not
Google Play. The Google Play build is a separate experimental branch and is
not the supported PocketHost base. Install Termux plugins such as
Termux:API from the same source as Termux itself; mixed signing keys do not
work together.

Verify the fresh base before running the installer:

```sh
termux-info | head -20
```

Expected values include `TERMUX_APK_RELEASE=F_DROID` or the GitHub release
marker, a current `TERMUX_VERSION` such as `0.118.3`, and `aarch64` on
64-bit phones. Android may warn that Termux was built for an older Android
version; the official app targets an older SDK (`targetSdkVersion=28` in
0.118.3). That warning affects app auto-updates, not package installation
inside Termux.

Prepare Android power settings **before** the installer command: set Termux
battery usage to **Unrestricted**, keep the phone charging, and keep Termux
in the foreground during installation. See
[Prepare Android for reliable background hosting](#prepare-android-for-reliable-background-hosting).

Use the single installer command in the [root README](../README.md) on a **fresh official Termux** Android installation. It installs required Termux and npm dependencies, creates `~/Projects/PocketHost-Standalone`, then uses the same guarded ownership markers and two panel runit service contracts as the existing A8 prototype. The A8-specific `cold-bootstrap-a8.mjs` and its live checkout are **not** invoked.

> **Current acceptance: FRESH_INSTALL_PASS (FR-04D3-PHYSICAL).** On 25 December 2026 a genuinely clean official F-Droid Termux 0.118.3 base on a Galaxy S22+ completed installation with final bootstrap `PASS`, panel health `loopback-http-200`, Python profile `pockethost-python` and Local Agent `prepared-disabled`, at source `eaa8654130979a9c7f6bc65778a7d553557ee52e`. The run needed three installer fixes found live: explicit `libc++`, current `proot-distro`/`libtalloc` solver versions, and `libexpat1` deb12u6 plus resume after the rootfs-created hold. A second clean-device run the same day then completed uninterrupted with the shortened one-command installer at source `c274861fd76dbb3da0bbea46daf2b0a9fb4d2642`, final `PASS` and panel health `loopback-http-200`. See [FR-04D3 acceptance contract](FRESH_INSTALL_ACCEPTANCE.md#fr-04d3--complete-fresh-install--required-runtime-readiness).

## Fresh Termux package preparation

The README command refreshes signed indexes, requests `curl` and current `openssl` via native APT without removals, and checks that curl starts before retrieving the installer. The installer then prepares base tools, shared standard dependencies and the dedicated hosting runtime. A general `apt full-upgrade` is not part of this normal command. This fresh-only path may update necessary base dependencies; never run it as an updater on an existing host.

During APT package setup, configuration-file prompts can appear, for
example for `openssl.cnf`. On a genuinely fresh Termux with no custom
configuration, choose **Y** to install the package maintainer's version.
On an existing host, review each prompt individually.

The installer explicitly requests current `openssl` and `libc++` with the
bootstrap tools. On 25 December 2026 a fresh F-Droid Termux 0.118.3 on a
Galaxy S22+ paired current Node.js with an older bootstrap `libc++`, and
Node failed to start with a missing `__hash_memory` symbol before the
installer refused to continue. If a fresh base still reports a missing
SSL or C++ symbol, stop and inspect the exact solver/ABI compatibility
transition. During the historical FR-04 attempt, a full upgrade restored curl 8.24.0, but the original symbol was not captured; that is recovery evidence, not a routine requirement or authorization for broad upgrades. Use APT directly because `pkg` can depend on curl. Review configuration prompts individually; never overwrite existing customized configuration blindly.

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

Open `http://127.0.0.1:8787/` in the Android browser. To access it from another device on the trusted private LAN, open the LAN URL displayed in Settings → Network access (gateway port `18878`); owner login is required in the LAN. The bundled Agent is prepared but not configured; connect the GitHub account before pairing a new private execution repository. Keep management interfaces private; protected remote access requires both PocketHost authentication and Cloudflare Access. Never expose private development mode.

This installer is **not an updater**. To upgrade an installed panel, first verify the currently live SHA and use a separately designed guarded update path. The older A8 `fast-flow.mjs` is device/checkout-specific and is not a generic standalone updater.

On a new Android device, a real fresh-install acceptance test (dependencies, runit adoption, UI and LAN behavior) must be completed separately. Source/unit QA on the existing A8 does not equal that physical acceptance.

## Prepare Android for reliable background hosting

Configure these settings **after every fresh Termux installation**, including after uninstalling and reinstalling on a previously working phone. Android and manufacturer power management can suspend or terminate Termux and its child processes.

- **Battery optimization:** Android Settings → Apps → Special access → Optimize battery usage → All apps → disable optimization for Termux. On newer Android versions, use Apps → Termux → Battery → Unrestricted (if available).
- **Samsung / Android 9 (Galaxy A8):** Settings → Device care → Battery → App power management → Apps that won't be put to sleep. Add Termux and remove it from sleeping apps. On newer One UI, look for Battery → Background usage limits → Never sleeping apps. Menu names vary by firmware.
- **Background operation:** allow background activity and background network access for Termux where offered. Avoid power-saving mode, automatic memory cleanup affecting Termux, force-stop and third-party task killers on a dedicated hosting phone. Keep its ongoing service notification enabled.
- **Wake lock:** in Termux, run:

  ```sh
  termux-wake-lock
  ```

  This helps keep the CPU awake; it does not prevent every process kill. Battery optimization exemptions also matter. Release with `termux-wake-unlock` when no hosting or other workload needs it. Keep a dedicated server safely powered and ventilated.

During installation or lengthy QA, keep Termux visible in the foreground with the display on if background execution is unreliable. Normal hosting should work with the display off: verify this after configuration by checking the panel and Local Agent from another device on the trusted LAN, then perform a longer soak. Do not treat SSH reachability alone as proof that child processes are healthy.

**A8 field observation, 13 December 2026:** the owner reports that Termux previously ran for over a month before intentional uninstallation. After reinstalling, several QA commands ended with uncertain Android suspend/stop effects and exit 126, despite working SSH. The two outstanding Node regressions passed after the owner brought Termux to the foreground. This supports checking restored power/background settings first; the exact interruption cause and post-reinstall screen-off stability are not yet established. Do not blindly replay an UNKNOWN task: reconcile the actual checkout, process and operation state first.

**Android 12+:** additional child-process (phantom process) and excessive-CPU limits may apply. These are distinct from the Android 9 A8 issue. See the [official Termux warning](https://github.com/termux/termux-app#termux-app-and-plugins), [Android Doze / App Standby guidance](https://developer.android.com/training/monitoring-device-state/doze-standby), [Samsung Android 9 Device care guidance](https://www.samsung.com/uk/support/mobile-devices/how-to-optimise-the-performance-of-a-galaxy-smartphone/) and [Samsung newer battery optimization guidance](https://www.samsung.com/us/support/galaxy-battery/optimization/). Do not apply global ADB settings, root modifications or install Companion/Shizuku just to address this baseline. Wake locks and runit are not guarantees against OS-level process termination or reboot; reboot persistence is a separate scope.

