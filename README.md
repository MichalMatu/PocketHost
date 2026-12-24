# PocketHost v1

**PocketHost** is a self-hosted management and application-hosting panel for **Android running official Termux**. It provides one place to inspect the host, manage owned services, and publish static websites and trusted Node.js or Python applications, locally or through explicitly owned Cloudflare routes. This owner-operated MVP provides private LAN and protected remote panel access; it is not a public multi-tenant hosting service.

**v1:** the accepted A8 application source, documentation and tests form the clean public baseline. Two real applications have passed scoped operational verification; see [current handoff](docs/HANDOFF_NEXT_CHAT.md) and [known limitations](docs/VALIDATION_FOLLOWUPS.md). The running private A8 commit has not been restarted or replaced by this public history reset.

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

## Install on a fresh Termux device

Run this single command **only in a fresh official Termux installation** (not Android's system shell or an existing configured host). The initial APT step prepares the downloader and its current OpenSSL dependencies; a general full upgrade is not a routine PocketHost prerequisite.

```sh
apt-get -o APT::Update::Error-Mode=any update && apt-get --no-remove -y install curl openssl && curl --version >/dev/null && bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/MichalMatu/PocketHost/main/install.sh | sh'
```

The installer prepares the required Termux and npm dependencies, including the shared standard-tools plan (ttyd, Restic, OpenSSH, Cloudflared and Mosquitto), verifies executable startup, disposable terminal HTTP/WebSocket and hosting readiness, then registers and starts **only** PocketHost's own runit panel services. Network tools are installed, not automatically enabled. It prints the local panel URL `http://127.0.0.1:8787/`. The network settings can enable a private-LAN address after installation. Internet access is needed to download packages and source. If `curl` reports a missing SSL symbol, stop and follow the [bootstrap troubleshooting steps](docs/INSTALLATION.md#fresh-termux-package-preparation) before retrying.

**Fresh-install only:** it refuses to overwrite an existing PocketHost checkout, service or owner record; do not run it on an already configured A8 or as an upgrade. For a specific published release, prefix the command with `POCKETHOST_REF=v1.0.1` after that tag exists. This does **not** install Termux:Boot, guarantee Android reboot persistence, or publish the unauthenticated admin interface to the Internet. See [installation details](docs/INSTALLATION.md).

For a verified exact-source installation, use the [pinned installer procedure](docs/INSTALLATION.md#verified-source-installation) with the independently checked bootstrap SHA-256 and `POCKETHOST_EXPECTED_SHA`.

## Features

- **Host and services:** dashboard, health/diagnostics, runit service inventory, manual recovery controls, Termux packages, SSH and terminal.
- **Static Hosting:** create owned websites from HTML, folders or ZIP archives, inspect releases, update content, serve over HTTP and roll back.
- **Node.js Hosting:** owner-gated source intake, dependency/build preparation, guarded release deployment, start/stop, readiness checks, logs, update and rollback.
- **Python Hosting:** pinned source and reviewed dependency/frontend preparation, Debian ARM64 runtime, owned persistent data and guarded lifecycle.
- **Application Starters:** single-file HTML, HTML + CSS, and trusted Node HTTP/JSON API drafts with explicit staging and deployment.
- **SQLite Studio:** read-only inspection of private SQLite databases in owned Node projects, with table/view schema and bounded row pagination.
- **Operations:** project inventories, release histories, bounded runtime logs, an independent Local Agent console, local MQTT diagnostics and on-demand health checks.
- **Backups:** encrypted on-device Restic snapshots of the scoped Node project source, with an **isolated staging restore** verified on Samsung A8. Versions/rollback are distinct from backup.

## Verified baseline

The latest verified device state and operational evidence are in the [current handoff](docs/HANDOFF_NEXT_CHAT.md), distinct from public main. The following November baseline is historical.

On **23 November 2026**, source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4` passed the complete A8 G0–G2 qualification: **486/486 UI assertions**, **469 Node tests passed / 1 skipped**, **76.11% Node line coverage**, structure/boundaries/budgets, lint, formatting, TypeScript and production Vite build. See [quality evidence](docs/QUALITY_GATES.md).

The last separately attested **deployed DEV** revision was `baeacfbc127f8c679bc6e2ee886bb4fe199edb70`; a successful source test is **not** a device deployment. The owner has accepted the browser UX at the present stage. No Android reboot, full-device-loss recovery or public-hosting certification is implied.

## Scope and safety

- The standard owner panel uses PocketHost authentication. Any private development mode is explicitly owner-controlled; LAN peers do not automatically receive owner authority. The protected remote panel uses separate Cloudflare Access plus PocketHost authentication. Do not publish or port-forward management/SSH/MQTT through ordinary application publishing.
- Trusted hosted Node code runs under the **same Termux UID**; it is not a container or sandbox for untrusted workloads.
- A local encrypted Restic restore and integrity verification do **not** establish off-device disaster recovery. Preserve backup credentials separately and qualify off-device recovery before relying on the phone as the sole copy.
- Android reboot persistence, full public-hosting/endurance qualification and untrusted-app isolation are separately gated; scoped real named publishing is implemented.

## Repository layout

| Location                    | Purpose                                                   |
| --------------------------- | --------------------------------------------------------- |
| `apps/admin`                | Browser panel and Node-side Vite API integration          |
| `src/shared`, `src/modules` | Portable contracts and Termux host adapters               |
| `ops/termux`                | Guarded A8 host and deployment operations                 |
| `scripts`, `tests`          | Quality gates, targeted QA and tooling                    |
| `docs`                      | Current architecture, maintenance and acceptance evidence |

The workspace specifies **Node.js 22+**. Development dependencies are declared in the root and `apps/admin/package.json`. For an A8 deployment or tests, use the existing paired Termux Local Agent and its SHA-pinned guarded workflow—not a generic local run or an unguarded service restart.

## Documentation

Start with [documentation index](docs/README.md), [architecture](docs/ARCHITECTURE.md), [current handoff](docs/HANDOFF_NEXT_CHAT.md) and [agent rules](AGENTS.md). Detailed historical development logs remain available in Git history rather than filling the current documentation tree.

## Next development stage

The owner has limited current work to verifying the two real services on A8 and reconciling Cloudflare. No further DEV features until the owner provides the next scope. See [the sole current queue](docs/NEXT_STEPS.md#resume-here), [verified handoff](docs/HANDOFF_NEXT_CHAT.md) and [parked roadmap](docs/ROADMAP.md). Historical acceptance and prior development plans remain in Git history, not active instructions.
