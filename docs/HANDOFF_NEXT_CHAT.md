---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD, never assume a handoff SHA is current.
- Last device-attested DEV runtime: `7ac8d2de32b5ec3b4e14a38fe99ebcbce5ff0877` ([FAST DEV deployment PASS](https://github.com/MichalMatu/local-agent/commit/b9d6355f777251580342f0846c64e24d91648ed1); full QA/build deferred). Last qualified refresh stability source: `ab012f45960ebd9894273c0ebbb67282eed2d3a0`.
- Hosting accepted by owner for this stage; use [visual composition standard](VISUAL_COMPOSITION_STANDARD.md) as the sole reference. Whole-product visual acceptance remains OPEN.
- Historical G0–G2 qualified source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. See [quality evidence](QUALITY_GATES.md). Frozen v1 tag is not a new deployment.

## Current slice — owner-directed FAST DEV simplification (2 December)

Owner approved six areas, one coherent section per guarded refresh; no new CSS or feature expansion. Full QA/build at final checkpoint. Preserve read-only evidence and existing mutation guards.

1. Backups: remove Backup readiness and Website versions link; keep Restic detection and local recovery guidance within the relevant backup cards. Deployed at `72d02c6`; owner visual review pending.
2. Android & Shizuku: removed redundant standalone Android bridge card on Shell; authorization and actionable warnings retained. Deployed at `58738a0`; owner visual review pending.
3. Dashboard: recent events now omit collector-started before taking seven, use readable labels and dates, and retain stored history. Deployed at `dd19d23`; owner visual review pending. Transition audit: service recovery from unknown is an availability observation, not proof of a restart; battery/storage recovery thresholds compare adjacent samples, so gradual recovery can be missed. Collector logic unchanged in this UI slice; assess separately with targeted fixtures before modifying historical event semantics.
4. Monitoring first UI slice: removed redundant Telemetry sources and disconnected event placeholder; source access retains process limitations. Taller process inventory, sortable table headers, verified self label, raw ticks and ownership only in details. Deployed at `d05731f`. [A8 read-only capability probe](https://github.com/MichalMatu/local-agent/commit/fbf604dd891cc0bb208c2dfdc9b3041ffed58dba): Android arm64, sysconf tick rate 100, Node boot clock matched CLOCK_BOOTTIME, same-process counters readable, elapsed time derivable, Termux ps supports etimes/pcpu. `/proc/uptime` is restricted; getconf unavailable. Real CPU/time metrics require verified runtime tick source and backend changes, separate QA/build and guarded non-HMR deployment; defer that follow-up until after UI-only slices, never bypass deployment admission or mislabel lifetime ps pcpu as live CPU. No invented measurements or backend changes yet. Package probe intentionally not run here. Shared presentation with Shizuku remains to assess.
5. Node Hosting: catalog now automatically reads toolchain availability and registry summary, with global Refresh; old diagnostics URL displays the catalog rather than a separate screen. Node version remains in Packages; npm version is shown here. Diagnostics deployed at `9fc7dc1`. Node backups moved to canonical Backups & Recovery; legacy `/projects/backups` redirects, automatic GET status and authorized snapshot listing, global Refresh resets approval and selected snapshot, existing feature flag/owner/one-shot/staging guards retained. Deployed at `7ac8d2d`; no actual backup or restore executed. Existing workflow fixture retains manual mode for independent guard tests.
6. Deployments: reuses Hosting inventory hook and cards/rows, project names link to exact release workspace, three newest journal entries visible immediately, full history remains in project detail. No duplicate rollback link or routine success text. Independent failure states and previous rows during refresh retained. Candidate in this commit; deployment pending. Next: final exact-SHA QA/build and read-only visual verification for the UI sprint. Monitoring metrics remain a separately gated backend follow-up.

## Prior slice — Stable refresh and regression tooling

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
The initial exact-live E2E at `a4a6e41` [passed 21/30](https://github.com/MichalMatu/local-agent/commit/db695bd42ce097eeff02d6d38d4a37ab132a51ef). Static Traffic/Public Access moved 16 px; Node Traffic 72/12/12 px. The follow-up moves the Static inventory announcement inside a stable summary row and retains a display-only Node runtime sample during same-revision reads with execution blocked.

- Exact-source A8 [QA](https://github.com/MichalMatu/local-agent/commit/8cb1a8051e07bb85c43a598618fd379e5c1f04a9): 7/7 checks, 24/24 selected UI files in five batches, code budgets PASS.
- [Build](https://github.com/MichalMatu/local-agent/commit/cb197a5124857a88c0cc578926f81fbf9f8d11be) and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/a84f0d81ae05d56fcc77c38eef03e161172ca38b): PASS; exact live SHA, owner, PID/ticks, HTTP and unchanged protected services, project inventories and publication verified.
- Exact-live Mac [focused E2E 9/9](https://github.com/MichalMatu/local-agent/commit/2b6877f058b187e90151b3fb9e78cf41feebbbc5) and [complementary 21/21](https://github.com/MichalMatu/local-agent/commit/717b4916ba95e8907088616e58050f20eec47e73): all 30 cases PASS across mobile/tablet/desktop, LAN HTTP 200, zero measured anchor displacement, missing anchors, browser errors or writes. Phone Settings has a maximum layout-shift score of 0.0009, below the 0.02 threshold. These bounded delayed-GET/fixture replays do not certify every live data change or visual appearance.

**Refresh stability slice: technically qualified.** Full UX-07 and owner visual review remain OPEN. Next source/composition slice: audit Tools/Platform, starting with Backups and Local Agent against the accepted Hosting layout. Candidate source findings: Backups has numbered headings outside cards; Local Agent mixes compact monitoring and metric card presentation. Inspect the actual child components and obtain a scoped read-only baseline before deciding changes. Preserve backup distinctions, protected operations, raw logs, and polling behavior. No new runtime changes or tests for this documentation-only closeout.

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
