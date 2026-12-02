---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD, never assume a handoff SHA is current.
- Last device-attested DEV runtime: `a4a6e41f3e63670f13f759a076bde38411b905b9` (QA 12/12, 33/33 UI files, build/deploy PASS; Mac refresh E2E 21/30 PASS; owner visual review open).
- Hosting accepted by owner for this stage; use [visual composition standard](VISUAL_COMPOSITION_STANDARD.md) as the sole reference. Whole-product visual acceptance remains OPEN.
- Historical G0–G2 qualified source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. See [quality evidence](QUALITY_GATES.md). Frozen v1 tag is not a new deployment.

## Current slice — Stable refresh and regression tooling

Owner approved system-wide refresh stabilization and E2E regression after
observing jumps in Shizuku. Candidate covers Shizuku warning/diagnostics,
Hosting and Deployments inventory, Network Access read-only presentation,
Phone Settings draft controls, same-scope Traffic and Project Logs, and
Public Access feedback. Preserve verified views during pending reads; stale
presentation never authorizes a mutation. Failed or foreign project reads
still invalidate data where required. RefreshStatus is a persistent status slot.

New Playwright read-only regression replays bounded GET snapshots with delay
and local 503/traffic fixtures, samples geometry every animation frame at
three viewports, and rejects removed anchors, >2 px changes or >0.02 shift
score including recent input. See [Test Lab](TEST_LAB.md). No new packages.
A8 QA/build/deploy PASS. [Exact-live E2E receipt](https://github.com/MichalMatu/local-agent/commit/db695bd42ce097eeff02d6d38d4a37ab132a51ef): 21/30 PASS, LAN 200; zero writes and JS errors. Static Traffic/Public Access moved 16 px, Node Traffic 72/12/12 px. Follow-up candidate moves the static inventory announcement inside a stable summary row and retains a display-only Node runtime sample during same-revision reads with execution blocked. New interaction regressions; QA/build/deploy and repeated browser qualification pending. Full UX-07 and owner review remain OPEN.

Previous workspace feedback release `eee7bcd` passed QA 7/7, 36/36 UI files,
build/deploy, Mac 24/24 views and LAN 200. Exact receipts and known geometry
limitations in [prior handoff](https://github.com/MichalMatu/PocketHost/blob/5ef69830be0af575e79155372eceac5f67acfdfe/docs/HANDOFF_NEXT_CHAT.md).

## Prior accepted reference and live release

Dashboard/Monitoring cards-first and deduplication technical PASS; no independent visual acceptance. Removed duplicate monitoring status and Host inventory; /host redirects to /packages. Node version and architecture moved to Packages. Hosting stays unchanged. Packages body Refresh subsequently migrated in FAST DEV.

- [QA](https://github.com/MichalMatu/local-agent/commit/b881cacfa48f2b16a3b184553c9aab4e97ea43ba) 10/10 checks, 46/46 selected UI files, budgets PASS.
- [Build](https://github.com/MichalMatu/local-agent/commit/1fa97fc0ae50c0e7805f44917e2430044088e4c8) and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/dad0591a25bcc0102f59bbd7285d59ed0ad7f971) PASS. Protected services, inventories, publication and policy/token unchanged.
- [Mac after](https://github.com/MichalMatu/local-agent/commit/63c6c288436e025b447799af84648042c293a320): 9/9 views, 15 screenshots, no JS/request errors or layout flags. Dashboard first card 72/80/80 px; Packages 140/120/120 px. Geometry is not aesthetic or interaction acceptance.

Detailed earlier Hosting, Overview, tooling and UX-06 receipts remain in [UX execution plan](UX_EXECUTION_PLAN.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md), [Test Lab](TEST_LAB.md) and [previous handoff revision](https://github.com/MichalMatu/PocketHost/blob/45ee95f3f3540a3098a244516f679adf83f9176b/docs/HANDOFF_NEXT_CHAT.md). Do not replay passed scopes solely to recreate paperwork.

## Resume discipline

Follow [agent rules](../AGENTS.md), [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). Paired A8 alone executes project QA, builds and deploys. Mac Lab only read-only scoped captures on exact live SHA; no screenshots transferred without distinct authorization. No Codex, Work, GitHub Actions, scheduler or sandbox. Never restart from the panel's own terminal. Unknown or guard failure HOLD, no automatic replay. Standing consent for non-destructive exact-SHA QA/build/guarded DEV deploy; docs-only changes alone need no device action.

S1–S4 fixed owned worker lifecycle and isolated local encrypted Restic restore (10 files) previously passed; no physical reboot or off-device disaster recovery certification. CF1 closed; preserve existing public session. S8–S12 and CF2–CF5 deferred. Historical N12 task `pockethost-a8-night-n12-dde5a04-qa-20261122-v1` UNKNOWN; do not replay. Full UX-07 regression and owner visual acceptance remain open.
