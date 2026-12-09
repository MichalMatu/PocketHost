---
status: accepted
owner: core
last_reviewed: 2026-12-09
purpose: Current scoped qualification and historical evidence boundaries
---

# Quality gates

**Current:** ST-01–ST-04 CLOSED_SCOPED. Exact qualified and deployed A8 source `4d7ace037339b3d0c6a3c310565498d2ad1e33a3`. CL-02 repository cleanup PASS; CL-04 release QA PASS; CL-05 guarded deploy and scoped read-only browser observations complete. Owner panel acceptance recorded 9 December; CL-01–07 ACCEPTED / CLOSED_SCOPED. Final existing-code hardening qualified and deployed; see below. ST-02R deferred, original audit mapping incomplete. See [current handoff](HANDOFF_NEXT_CHAT.md).

## 9 December final release qualification

Previous qualified and deployed A8 source: `2d00f261846419df412f31e91df3b2c6fa949a09`. Full inventory: 128 backend and 109 UI test files, 237 total; 1465 passed, 0 current failures, 3 skipped backend cases. Source gates: Markdownlint, Prettier, root ESLint (0 errors/warnings), Admin ESLint (0 errors, 15 warnings), TypeScript root/admin, structure, documentation, boundaries, budgets and Vite production build PASS. UX-LOCK immutable baseline `0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7`, 173 checked paths PASS. 22 earlier lint errors corrected without changing the lock/checker; 15 warnings retained (12 mixed component exports, 3 hook dependencies).

- Full backend: 731 PASS, 3 SKIP of 734; lines 81.05%, branches 81.73%, functions 84.37%, above 75/78/78 gates. Skips: opt-in real runit HTTP E2E and two unsupported Android hardlink cases.
- UI: 734 PASS across 109 files. C timed out after 12 passing files; six remaining files passed in bounded single-file runs without background leakage. Count only distinct qualified files.
- Source/type/build and guarded deployment exit 0. Exact live SHA, protected services unchanged, clean QA/DEV, HTTP reachable; no tests inside deployment.
- Before/after Mac Lab: Dashboard, Static and Node catalogs at 390/768/1440, 9/9 views, 3 command-search captures and 4/4 GET probes each. No overflow, tab overlap, unlabeled controls, JS exceptions or failed requests. One mobile Dashboard console error unchanged, five canceled requests each. Screenshots remain private; automated metadata does not establish visual owner acceptance.
- A8 remote cleanup initially blocked by authentication. [Owner-approved Mac retirement](https://github.com/MichalMatu/local-agent/commit/1598e2aa61760ce6d083a31726aa7ace09a5421a): all three merged refs deleted atomically, zero ahead and no open PRs; main and active `feature/python-hosting` preserved. Independent branch inventory confirms only those two refs remain. Local main refs synced; no panel restart or credential changes.
- [Complete immutable release evidence](https://github.com/MichalMatu/PocketHost/blob/b3f76acb2756db66a054e89de22acd8a7d26c8c6/docs/QUALITY_GATES.md#9-december-final-release-qualification) preserves all original per-batch receipts, failed attempts, exact source and cleanup evidence.

At this earlier qualification, owner hands-on CL-06 was pending; now accepted on 9 December; no full product, physical reboot, WAN, endurance, real terminal/SSH browser session or off-device restore certification. Docs-only descendants do not invalidate this runtime evidence or require deployment.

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
