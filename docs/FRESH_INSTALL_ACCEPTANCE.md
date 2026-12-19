---
status: active
owner: product
last_reviewed: 2026-12-19
purpose: Current FR-04 journey and deferred clean install gate
---

# FR-04 — Fresh Install & User Journey

FR-04A–C/D0 CLOSED_SCOPED; FR-04D OPEN. The owner previously authorized a one-time reset and physical installation on the selected A8 only. That authority is consumed; do not reset or reinstall it again. [Historical onboarding, diagnostics, exact UX exception and receipts](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md). See [last verified state](HANDOFF_NEXT_CHAT.md) and [current queue](NEXT_STEPS.md#resume-here).

## FR-04D — Product journey

Owner confirmed panel and private LAN, GitHub and current native Agent pairing. Actual API ON/OFF readback, three project creations and Static lifecycle passed. Reuse the scoped Node/Python demo lifecycle evidence in the handoff. Check only missing owner-journey observations for source/stage/provision/runtime/health/logs/stop, owner UI confirmation, File Manager, terminal, monitoring and local backup/staging restore on test data. Quick/Named HTTPS only with separate applicable disposable hostname/account approval. No old data restoration, production migration, reboot or public panel.

## FR-04D3 — Complete Fresh Install / required runtime readiness

**IMPLEMENTATION_CLOSED_SCOPED / PHYSICAL_ACCEPTANCE_DEFERRED_BY_OWNER / FRESH_INSTALL_INCOMPLETE / RELEASE_BLOCKER P1 — owner decision 14 December 2026.** The previous scoped physical install and current A8 repair are historical PASS evidence, not acceptance of a complete clean installation. Standard PocketHost functionality must work immediately after the documented installation flow, without the owner discovering missing system packages and installing them manually. Do not mark Fresh Install complete or READY_FOR_FR05 until this gap is qualified.

Original evidence (before FR-04D3 candidate): `install.sh` installed git/curl/nodejs/python/termux-services/python-pip, but not ttyd; `cold-bootstrap-standalone.mjs` prepared hosting using the existing hosting readiness contract, not terminal readiness. On A8 ttyd installation hit stale APT package URLs (404); signed-index refresh resolved that, but ttyd/libwebsockets required OpenSSL ABI 4 while existing Node/Git/curl used ABI 3. Scoped repair and compatibility transaction passed (`14d6dae8`); live UI repair at `9a1fe841`, receipt `a3a85f4f`. This is not a fresh installer fix.

Acceptance contract:

- Audit all standard shipped features and their existing system prerequisites once; require Static/Node/Python hosting, terminal (ttyd), package manager, file manager, standard monitoring, and bundled Agent readiness as applicable to the standard profile. Audit other shipped baseline functions rather than guessing package names. Keep optional Android Companion/Shizuku, external credentials, opt-in networking/publication and per-project dependencies separate.
- Extend the existing canonical installation/preparation contract (`install.sh`, `ops/termux/cold-bootstrap-standalone.mjs`, existing host prerequisite and hosting preparation modules). Reuse it for explicit repair in the existing Packages flow; no second installer, duplicated package list, new daemon or unrelated UI changes.
- Resolve packages using current signed Termux indexes and native APT solver, with bounded retry only for clearly reconciled stale-index download failures. Check actual dependencies/ABI and compatibility, not just package presence. Do not hard-code today's transient versions as permanent truth, create fake library symlinks, bypass signatures, remove packages or blindly upgrade existing hosts. Review exact compatible transitions and preserve current applications; any broader upgrade on an existing host needs separate scope.
- Before a successful installation report, verify required executables/libraries and minimal real runtime smoke checks, including ttyd HTTP/WebSocket using an owned disposable inert process, clean package state, actual hosting runtime readiness and panel/Agent status. Required failure must produce an actionable incomplete stage, never false PASS. Keep owner account setup, credentials and explicit access selections separate.
- Targeted installer/contract regressions for missing ttyd, stale indexes, ABI mismatch, partial failure, idempotent repair, and no removal/unrelated upgrade; real A8 smoke without reinstalling working A8. A truly clean installation must be verified separately on an explicitly authorized disposable environment/device before closing the Fresh Install gate. Prior passed unrelated QA remains valid.

Implementation and incremental readiness passed; the actual clean-base transition remains unqualified. See [historical implementation evidence](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04D3-PHYSICAL — Deferred clean-install acceptance

**DEFERRED_BY_OWNER / NOT_RUN / RELEASE_BLOCKER P1 retained.** Owner must identify and authorize a disposable clean official Termux environment/device before execution. Preserve working A8; no reset or reinstall of it. On resumption use exact then-current qualified source and the documented one-command installer. Apply the FR-04D3 acceptance contract above, including the actual downloader/base ABI transition, standard dependency installation and download-only/apply path, runtime and terminal HTTP/WebSocket readiness, Static/Node/Python and panel/Agent first-run checks, and owner browser acceptance. Record exact source, real results and remaining blockers. Do not repeat unrelated passed QA. Separate FR-05 approval remains required.

## FR-04E — Closeout

Record exact runtime, terminal receipts, remaining blockers, owner acceptance and scope in the current handoff. Only mapped checks on A8, no repeat historical FR-03. No old DEV updater. Unknown task = HOLD. FR-05 separate; READY_FOR_FR05 requires actual installation and agreed journey qualification.

## Historical onboarding reference

## Preparation checkpoint

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04A — Owner reset (ready)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## Owner reset checkpoint

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04 — ADB readiness PASS

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04B — Clean environment and SSH fallback

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## Current checkpoint — package bootstrap recovery

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## Current checkpoint — SSH diagnostic fallback

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04C — Install and first-run UX

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## Current checkpoint — physical install PASS

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04D0 — First-run corrections and execution readiness

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## Current checkpoint — fresh Agent execution PASS

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).

## FR-04D0 — execution authorization and exact UX exception

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/FRESH_INSTALL_ACCEPTANCE.md).
