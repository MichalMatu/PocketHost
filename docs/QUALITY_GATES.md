---
status: accepted
owner: core
last_reviewed: 2026-12-11
purpose: Current scoped qualification and historical evidence boundaries
---

# Quality gates

**Current:** S12 Python Hosting and F01–F13b UX DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE. Exact qualified LIVE `12c7638f5024303f215029f2224765a03f12d5d3`. Earlier CL-01–07 accepted / CLOSED_SCOPED; ST-02R deferred. See [current handoff](HANDOFF_NEXT_CHAT.md).

## 10 December Python onboarding release

- A8 exact-source qualification: 254/254 test files (110 UI, 144 backend); backend 827 PASS, 3 SKIP, 0 failures. Coverage lines 82.72%, branches 81.59%, functions 85.82%, above 75/78/78 thresholds. Same three historical skips (opt-in real runit E2E and two unsupported Android hardlink cases).
- F09 full regression and guarded deploy at `60296d9`: UX-LOCK 200 paths, changed source checks and build PASS. Recovered batch timeout using exact-SHA remaining tests. Mac 9/9 views and 1/1 API GET, zero measured UI errors. [Immutable F09 receipts](https://github.com/MichalMatu/PocketHost/blob/983d45cddce6b54d4ea9f4e4f2a9953b47f5e849/docs/QUALITY_GATES.md#10-december-python-onboarding-release) preserve full evidence.

## F10–F12 scoped UX qualification

F10 header lifecycle and measured foreground-leader metrics (not total guest): QA 11/11, six test files; 16 mapped deferred. F11 logs/backups: QA 7/7, two files, nine mapped deferred. Both guarded deploys and Mac observations PASS. [Full F10/F11 receipts and earlier failures](https://github.com/MichalMatu/PocketHost/blob/bc25890cd64f7b87bf120b10b55187586111b909/docs/QUALITY_GATES.md#f10-runtime-header-and-metrics).

F12 verified staged source and release inventory: [QA](https://github.com/MichalMatu/local-agent/commit/ad481bf06dcafffdb6f5bb485772dcc46602070d) 7/7 checks, two selected files, nine mapped deferred; [deployment](https://github.com/MichalMatu/local-agent/commit/248daf6d08f5824278681e6cc7decb75dcb4fb65) exact LIVE, clean, UX-LOCK 201 paths PASS, protected services unchanged, HTTP reachable. [Mac observation](https://github.com/MichalMatu/local-agent/commit/761572f16a074772086b71ff43de9f7489240d30): 9/9 catalog/create views and 1/1 API GET; zero measured errors. No new whole-repo regression, populated live detail or actual app retirement/metrics acceptance. No owner project altered.

F13a source archive: 11/11 scoped checks, five test files (16 mapped deferred), guarded deployment and Mac 9/9 + GET PASS. See [dated checkpoint and exact receipts](checkpoints/2026-12-11-python-ux-handoff.md). At F13a, prepared/partial and provisioned retirement were unsupported. No owner files archived by QA.

F13b stopped-project archive: v2 10/11 checks PASS on `051ae3da`, with only UI test matcher failures; v3 test-only delta `12c7638f` format/lint/UI 3/3 PASS. Eight focused files selected across v2; 24 mapped files deferred. Guarded deploy and Mac catalog 3/3 + GET PASS. [Exact receipts and scope](checkpoints/2026-12-11-python-f13b-closeout.md). No new full release regression or owner archive performed.

## 9 December final release qualification

Prior A8 LIVE `2d00f261846419df412f31e91df3b2c6fa949a09`: 237 files, 1465 PASS / 3 SKIP, coverage 81.05/81.73/84.37%, static/type/build PASS, 15 admin lint warnings then retained. Guarded deploy PASS. Mac 9/9 views and 4/4 GETs before/after; one existing mobile Dashboard console error. Owner-approved retirement of three merged branches verified. [Immutable full evidence](https://github.com/MichalMatu/PocketHost/blob/b3f76acb2756db66a054e89de22acd8a7d26c8c6/docs/QUALITY_GATES.md#9-december-final-release-qualification) preserves all receipts, failures, limits and cleanup. Later hardening below supersedes this baseline.

## Final existing-code hardening — 9 December

Exact qualified and deployed A8 source `4d7ace037339b3d0c6a3c310565498d2ad1e33a3`. Hook dependencies/revision invalidation and feature-local React export separation; no new UX or feature scope. Three focused qualification stages PASS. The first full static/build run stopped on the inherited documentation budget; corrected docs without weakening the gate. Final full static/type/build PASS: root/admin ESLint **0 errors / 0 warnings**, format, Markdownlint, structure, docs, boundaries, budgets, UX-LOCK 183 paths, Vite 3353 modules.

- Full backend: 128 files, 731 PASS, 3 SKIP; coverage 81.03% lines, 81.63% branches, 84.37% functions (75/78/78 thresholds).
- Full UI: 109 files, 734 PASS across A–F (60/116/145/135/121/157); no timeout or background leakage.
- Aggregate: 237/237 test files, 1465 PASS, 3 SKIP, 0 failures. Opt-in real runit E2E and two unsupported Android hardlink cases remain skipped, not certified.
- [Guarded deployment](https://github.com/MichalMatu/local-agent/commit/961352dd05bf170c6a239b5030514820b2790501): exact LIVE/QA SHA, protected services unchanged, owned HTTP reachable.
- [After Lab](https://github.com/MichalMatu/local-agent/commit/2362e8f86d1810175a7c682eee543c5bbc29d29d): 9/9 views, 4/4 GETs, 3 command-search captures; no overflow, overlap, unlabeled or undersized controls, JS exceptions or failed requests. Five canceled requests; one pre-existing mobile Dashboard console error repeated. Capture retains counts, not raw console messages; root cause remains unclassified. No blind product fix or assertion of a zero-console-error baseline.
- Immutable task evidence at [control checkpoint](https://github.com/MichalMatu/local-agent/tree/2362e8f86d1810175a7c682eee543c5bbc29d29d); task IDs start with `pockethost-a8-final-edge-` (static-build-v2, node-coverage, UI A–F, guarded-deploy), plus Mac final-edge-after. Prior exact-source qualification retained.

ACCEPTED / CLOSED_SCOPED. CL-06 owner panel acceptance recorded on 9 December; CL-07 documentation closed. [A8 ref sync and read-only preflight PASS](https://github.com/MichalMatu/local-agent/commit/e28e7370a916cd5227983f2788eb09717b09a84d) at `9b284294`: clean QA/DEV, exact LIVE unchanged, HTTP reachable, no restart/tests/deploy. This acceptance commit is docs-only. Full product/real terminal/SSH/reboot/off-device/WAN/endurance acceptance is not established.

Historical P01–P07 focused QA and seven guarded deployments passed on A8 at the 7 December baseline `7e44b688d29ec004f777152e1588bae37bdc8ec2`; [exact evidence](checkpoints/2026-12-07-existing-code-closeout.md).

Historical G0–G2 at `d2bacd081ad0879d49a08e3c7fd97789185ad6e4` (23 November): structure/docs/boundaries/budgets, format, lint/types, Vite build PASS; Node 469 PASS / 1 SKIP; UI 486/486 under former filter; coverage 76.11% lines, 81.72% branches, 80.50% functions. G3 physical reboot, broad restore and resilience not certified. [Full historical gate register](https://github.com/MichalMatu/PocketHost/blob/7e44b688d29ec004f777152e1588bae37bdc8ec2/docs/QUALITY_GATES.md) preserves commands, SHA, failed attempts, skipped/deferred cases and receipts.

## Sprint 4 closure — layered QA

Historical layered quality evidence: 503 Node PASS / 1 SKIP and 490 UI PASS at earlier sources; subsequent focused backup repair; not a current aggregate.

## Sprint 5 closure — Traffic Analytics

Collector, history, bounded performance and scoped API/UI integration qualified; existing-project live adoption not established.

## Engineering constraints

New production files: 24 KiB / 700 lines; test files: 32 KiB / 1200 lines; pinned oversized files must not grow. No privileged host imports in browser. A8-only execution, exact SHA, standing routine QA consent; Fast Flow deployment is not QA. Docs-only changes do not rebuild or restart.

## Sprint 6 closure — SQLite Studio

Native read-only isolated SQLite and scoped integration/performance qualified; no customer database used.

## Sprint 7 closure — Application Starters

Historical 191/191 mapped UI and isolated fixtures PASS, scoped deployment; no live runtime rollback qualification.

## CF1 scoped QA and DEV deployment

Historical isolated origin/connector, UI and scoped deployment qualified; owner confirmed manual public HTTPS.

## CF1 UX closeout — 2026-11-25

Historical clipboard mocks and UX correction qualified; not a fresh WAN or physical browser claim.

Current scope uses [agent rules](../AGENTS.md), [guarded iteration](DEV_ITERATION.md) and [current handoff](HANDOFF_NEXT_CHAT.md).
