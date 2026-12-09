---
status: accepted
owner: core
last_reviewed: 2026-12-09
purpose: Current scoped qualification and historical evidence boundaries
---

# Quality gates

**Current:** ST-01–ST-04 CLOSED_SCOPED. Exact qualified and deployed A8 source `2d00f261846419df412f31e91df3b2c6fa949a09`. CL-02 repository cleanup PASS; CL-04 release QA PASS; CL-05 guarded deploy and scoped read-only browser observations complete. Owner acceptance remains pending; DEVELOPMENT HOLD. ST-02R deferred, original audit mapping incomplete. See [current handoff](HANDOFF_NEXT_CHAT.md).

## 9 December final release qualification

Exact A8 runtime and QA source: `2d00f261846419df412f31e91df3b2c6fa949a09`. Full inventory: 128 backend and 109 UI test files, 237 total; 1465 passed, 0 current failures, 3 skipped backend cases. Source gates: Markdownlint, Prettier, root ESLint (0 errors/warnings), Admin ESLint (0 errors, 15 warnings), TypeScript root/admin, structure, documentation, boundaries, budgets and Vite production build PASS. UX-LOCK immutable baseline `0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7`, 173 checked paths PASS. 22 earlier lint errors corrected without changing the lock/checker; 15 warnings retained (12 mixed component exports, 3 hook dependencies).

- [Full backend coverage](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-node-coverage-20261209-v1.json): 731 PASS, 3 SKIP of 734; lines 81.05%, branches 81.73%, functions 84.37%, above 75/78/78 gates. Skips: opt-in real runit HTTP E2E and two unsupported Android hardlink cases.
- UI 734 PASS across 109 files: [A](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-a-20261209-v1.json), [B](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-b-20261209-v1.json), [C partial](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-c-20261209-v1.json), [C retry](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-c-retry-20261209-v1.json), [C tail](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-c-tail-20261209-v1.json), [D](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-d-20261209-v1.json), [E](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-e-20261209-v1.json), [F](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-ui-f-20261209-v1.json). C timed out after 12 passing files; six remaining files passed in bounded single-file runs without background leakage. Count only distinct qualified files.
- [Source gates](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-source-gates-20261209-v1.json) and [final static/type/build](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl04-final-type-build-20261209-v1.json): exit 0. [Guarded deployment](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl05-guarded-deploy-20261209-v1.json): exact live SHA, protected services unchanged, clean QA/DEV, HTTP reachable; no tests inside deployment.
- [Before Lab](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cl05-before-20261209-v1.json) / [after Lab](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cl05-after-20261209-v1.json): Dashboard, Static and Node catalogs at 390/768/1440, 9/9 rendered views, 3 command-search captures, 4/4 valid GET probes each. No overflow, tab overlap, unlabeled controls, JS exceptions or failed requests. One mobile Dashboard console error unchanged, five canceled requests each. Screenshots remain private; automated metadata does not establish visual owner acceptance.
- [Ref cleanup attempt](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl02-final-ref-cleanup-20261209-v1.json) and [authenticated retry](https://github.com/MichalMatu/local-agent/blob/f5a7327c6bef6dcd10c856af31e313f9b51a2127/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cl02-authenticated-ref-cleanup-20261209-v2.json): A8 HTTPS push authentication and authenticated GitHub CLI session absent; neither attempt deleted branches. Both inactive local main refs synced to the qualified source. Verified merged refs `ux/cards-first-hosting-next-three`, `ux/hosting-row-loading-stability`, `work/ux-test-lab-readiness-20261126` each zero ahead of main, no open PRs.
- [Owner-approved Mac retirement](https://github.com/MichalMatu/local-agent/commit/1598e2aa61760ce6d083a31726aa7ace09a5421a): all three merged refs deleted atomically, exit 0, existing GitHub CLI session, main and active `feature/python-hosting` preserved. Independent remote branch inventory confirms only those two refs remain. [A8 docs-only ref sync](https://github.com/MichalMatu/local-agent/commit/dc98080b49a48eaced04df5ba7f718c1bbc93638): both local main refs at 8edf5fc, LIVE/QA remain 2d00f26, clean, owned HTTP reachable. No panel restart or credential changes.

Owner hands-on CL-06 remains pending; no full product, physical reboot, WAN, endurance, real terminal/SSH browser session or off-device restore certification. Docs-only descendants do not invalidate this runtime evidence or require deployment.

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
