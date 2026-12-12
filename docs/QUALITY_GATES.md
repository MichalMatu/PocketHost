---
status: accepted
owner: core
last_reviewed: 2026-12-12
purpose: Current scoped qualification and historical evidence boundaries
---

# Quality gates

**Current:** CF-P01 CLOSED_SCOPED / ACCEPTED. Exact qualified A8 LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`. Private-LAN Recovery R01–R05 remains CLOSED_SCOPED at prior LIVE `d62dc05b`. Prior Python Hosting and F01–F13b UX evidence retained; owner interactive acceptance separate. Earlier CL-01–07 accepted / CLOSED_SCOPED; ST-02R deferred. See [current handoff](HANDOFF_NEXT_CHAT.md).

## 12 December — CF-P02 named publication preflight

**IN PROGRESS / NOT QUALIFIED.** Source candidate `9b52d6f037169c37e04bb58d4c74347729bcf1fd`. [Fresh A8 preflight](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-preflight-20261212-v1.json) PASS: exact live SHA unchanged, clean QA/DEV, protected-service baseline and all three existing Quick publication identities/URLs observed. [Read-only connector capability](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-connector-capability-20261212-v2.json) PASS (v1 rejected before execution for transport budget). No source QA, named live HTTPS, UX-LOCK qualification or deployment PASS claimed for CF-P02. See [handoff](HANDOFF_NEXT_CHAT.md#cf-p02--named-publication-in-progress).

## 12 December — CF-P01 temporary HTTPS parity

**CLOSED_SCOPED / ACCEPTED.** Exact production LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`; Test Lab only descendant `536bcf09b16a0cd6aac6d191744f3dd019b2e609`. Static/Node/Python share the existing Quick Tunnel worker, kind-aware admission and Public access panel/hook; Python uses the existing HTTP origin transport. Services → Cloudflare includes all three. No new supervisor, persistence migration, Named Tunnel or DNS changes.

- [A8 focused QA](https://github.com/MichalMatu/local-agent/commit/a8ae7fba785a52315a246f1dc531bf8f1c3ffd3a): exact production SHA, 19/19 checks PASS (syntax, format, structure, boundaries, both lints/types, nine backend and three UI test files). 29 other mapped files deferred; no full regression or standalone build certification.
- [Guarded deployment](https://github.com/MichalMatu/local-agent/commit/2f799f52ed72104f711b63165ad2ca9ba19010d0): UX-LOCK 208 paths PASS, exact LIVE/checkout and panel HTTP verified, protected services unchanged. Both Python apps retained releases, ports, PID/start ticks, LAN root/health HTTP 200. Publication inventories HTTP 200, zero sessions in each runtime, Node/Python enabled, limit eight per kind; exact Python detail GET 200/stopped/identity match. No publication POST or WAN operation.
- [Before](https://github.com/MichalMatu/local-agent/commit/3847ecb66d2730aa6e7f3d5dcc93d229531b4cf8) and [after](https://github.com/MichalMatu/local-agent/commit/71acaad3750e10c290c78d6fb9f3c19931f8483c): 12/12 matching observations each at 390/768/1440, Cloudflare, Static/Node Public access, Python Overview. Zero new overflow/overlap, unlabeled/small controls, JS/console/failed/blocked requests. Two existing small controls on Cloudflare unchanged, two canceled requests per run set. Loading observations recorded; single samples do not certify latency or all delayed-read transitions.
- [Lab QA](https://github.com/MichalMatu/local-agent/commit/1413e79f44d8f2c026d4210e2fa3478a24cf60eb): first task rejected before execution for transport budget; corrected task 4/4 PASS, no deploy. [Python Public access](https://github.com/MichalMatu/local-agent/commit/e0f09c0c626fec6bd6bb501f1de54d4fa369cf6b): 3/3 views, no measured geometry/control/request/JS/console errors. Total 27 observed views, not interactive live publish/unpublish acceptance. Screenshots remain local.

Real HTTPS acceptance (owner-authorized disposable fixtures):
- [Static first attempt](https://github.com/MichalMatu/local-agent/commit/03f40bcc8a4cd1c28a60f37e8e906f02a75d6d20): local HTTP PASS, external probe timed out, fixture cleanup PASS. [Read-only diagnostic](https://github.com/MichalMatu/local-agent/commit/b45588df691d0527bd9a0acf0758a382187bf23e): zero active sessions, prior fixture stopped, general DNS/TLS reachable.
- [Static discriminating test](https://github.com/MichalMatu/local-agent/commit/0b5ef6b3d190e1e184bb04298ba8c56795bc334a): system DNS ENOTFOUND for newly assigned address; verified TLS with DNS IPv4 fallback returned HTTP 200 and exact synthetic marker match. Overview identity correct, unpublish HTTP 530 without marker, fixture removed, catalog/inventory restored, pre/post protected service preflight PASS. No product change required.
- Node.js and Python: owner confirmed successful manual acceptance on 12 December ("wszystko dziala prawidlowo") following the requested publish/HTTPS/unpublish checklist. Automated Node task submission blocked by connector; no automated Node/Python external HTTPS receipts or measured marker/status codes claimed.

[Final read-only inventory/protected-service check](https://github.com/MichalMatu/local-agent/commit/817eac5cf31f76a81bc563d8862e5639604d660c) PASS: three active publications intentionally retained by owner. CF-P02 preflight additionally recorded their individual identities and URLs. This is not a new real-session continuity qualification across a CF-P02 deployment.

## 12 December — Recovery MVP closeout

- R05B v3 at `c40b4c9`: format, structure, docs, boundaries, root lint, Markdown, root/admin types and 14 selected backend files PASS. UI 51/52 PASS; one Static navigation expectation failed. Exact test-only delta `d62dc05` fixed the expectation for lazy recovery settings; the affected UI file and code budgets PASS. No production delta between those two SHAs. Admin lint and 48 additional mapped files were deferred by the regression selection; no claim of a new whole-repo qualification.
- Guarded deployment `d62dc05` PASS: UX-LOCK 208 paths, protected services unchanged, both Python releases/ports/PIDs/start ticks preserved during panel refresh, HTTP/health 200 before and after. [Deployment receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-recovery-r05b-guarded-deploy-20261211-v1.json).
- Owner reboot after deployment occurred before new recovery opt-ins were established. Both Python apps were restored and opted in via checked operations; Orbit and Between opted in and started; source-staged BizPage stayed stopped. [Reboot observation](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-owner-reboot-readonly-20261211-v1.json), [Python settings/start](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-enable-python-recovery-20261211-v2.json), [Static/Node settings](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-enable-node-static-recovery-20261211-v1.json).
- Fresh A8 verification 12 December 09:34 UTC: exact clean DEV/QA and LIVE, owned panel reachable, protected baseline attested; IleStoi, PhotoMap, Orbit and Between running with HTTP 200; both Static health checks true. BizPage remains source-staged/desired stopped. All five boot/crash settings true, pending false, attempts zero. No test replay, deployment, restart or mutation in this verification. Physical reboot/crash after opt-in not exercised; new recovery UI visual/interactive acceptance and full regression remain separate. No Cloudflare work authorized.

Receipts: [R05B regression](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-recovery-r05b-final-regression-20261211-v3.json) · [test-only correction](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-recovery-r05b-static-navigation-qa-20261211-v1.json) · [guarded deploy](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-recovery-r05b-guarded-deploy-20261211-v1.json) · [12 December live readback](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-mvp-recovery-closeout-readonly-20261212-v1.json).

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
