---
status: active
owner: core
last_reviewed: 2026-12-16
purpose: Scoped quality evidence and final release gate status
---

# Quality gates

**Current:** [handoff](HANDOFF_NEXT_CHAT.md). A8 LIVE `ffbcac78571023262957839f382e1fcd37fdafc9`, management/Termux /closeup CLOSED_SCOPED, FR-04D independently OPEN. HLC-01 functional QA PASS_SCOPED; [current HLC evidence](HOSTING_LIFECYCLE_STORAGE.md). Final scoped HLC-01 quality and rollout PASS; owner visual acceptance PASS (16 December), CLOSED_SCOPED / ACCEPTED. Owner deferred heavy tests and extended checks until later; unqualified geometry and large-inventory/release gates remain tracked, not PASS.

## 16 December — shared foreground refresh

Exact LIVE `ffbcac78571023262957839f382e1fcd37fdafc9`. [Inventory and initial QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/9f7f24f6568fed16f89743ebd95703e129461c5d): 32 shared read-registration files, three local spinner files (Security), 18 skeleton files, four refresh-key files; format, structure, root/admin lint and admin types PASS. Initial code budget failed on the UX-LOCK file; scanner extracted unchanged, no limit or baseline change. [Tooling format/lint and budget/UX-LOCK tests PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/0094698aaa2051b4617bd6985811e7ea1dbc03d1); first UI selection held before execution because it omitted a changed test. [Focused UI V3 PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/adc638d5e263254626e3df1ce9521672dff12d37): six mapped files in two runner batches, both PASS; remaining mapped files deferred. [Guarded deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/c5ca71da0a13031abedfd08a28df5d8c237d8566): UX-LOCK 266 paths, changed browser modules, local/LAN management and archive reads, protected service identities, configuration and fixtures unchanged. No lifecycle mutation. Live delayed-read geometry for new archive/project backup routes NOT_RUN; no full regression or owner visual acceptance claim.

## 16 December — HLC-01 flat workspace closeout

Previous LIVE `853db0861f3455147df72f54c62360fc535c48a9`. [UI QA V3 PASS](https://github.com/MichalMatu/pockethost-a8-agent/blob/agent-control/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-hlc01-flat-backups-ux-qa-20261215-v3.json): format, root/admin lint, admin types, two focused Node test files and eight UI test files. [First rollout rollback PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/3fab067266e929434481c3b14e04554446cb81f6): missing shell admission for /archives. [Auth shell QA V2 PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/35b1b5ea70d55a237c09712ba57a1010f8a20f7e): format, structure, boundaries, root lint/types and two focused auth test files. [Guarded deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/aa6bf1913288ca99dc7c543f1d7171747c2b30db): UX-LOCK 265 paths, /archives, /project-backups and /backups shells, local/LAN archive inventory reads, protected services and hosting fixtures unchanged, raw-origin API denied. Owner visual acceptance pending. No real project mutation or full QA replay.

## 15 December — HLC-01 scoped rollout

Initial HLC LIVE `7e50dfdcfbf58fe0a0e938683ae9c1b6f6458f1e`. [Quality V2 PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/cbb5bfd79561632c63c949c1cc3c6a2cc24c2546): six mapped checks. [Preflight PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/b7bcfb16b797ad18fb737a36cb5837c4ae289580): UX-LOCK 264 paths, full delta and rollback/protected guards. [Guarded deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/df2904a3722d0a8fcdc8c22d9b5fea3c240531e2): archive inventory reads for all three runtimes on local and LAN, preserved fixtures, account mode and protected services. Owner visual acceptance NOT_RUN; no real project deletion or full QA replay.

## 15 December — management and Termux closeout

Owner accepted the final compact Runit screenshot. [Exact-head QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/2ec9868194dd2eb6a670b91014f37ba63daea7a6) admin types and seven UI files PASS, [LIVE](https://github.com/MichalMatu/pockethost-a8-agent/commit/104de206bf9fa178d2b38047583f0395896dbc79) UX-LOCK 253/253 PASS. Actual owned SSH lifecycle/autostart, synthetic key CRUD, MQTT loopback lifecycle and isolated roundtrip, prior navigation/HTTP and focused UI gates passed within scope. See [immutable sprint evidence](https://github.com/MichalMatu/PocketHost/blob/04d9169e980fb1b37e68736e1eebe33284cd6ecb/docs/HANDOFF_NEXT_CHAT.md). Final source qualification and read-only LIVE attestation PASS, CLOSED_SCOPED; no actual external broker, reboot, reinstall or FR-04D completion claim.

- [Source QA V2](https://github.com/MichalMatu/pockethost-a8-agent/blob/cd3cfbfb2f35dc76e591917e0e979fa086905dca/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-management-closeup-source-qa-20261215-v2.json): `72ed863326e27f8b3cb34f0799d76a92afc1487d`, 10/10 gates, UX-LOCK 253/253, structure/docs/boundaries/code budgets/format/Markdown PASS (58 files, zero errors), root ESLint 389 files and admin ESLint 441 files zero errors, root types PASS. Six nonblocking React warnings in Python workspace, Security page/auth gate and MQTT Explorer retained.
- [Backend](https://github.com/MichalMatu/pockethost-a8-agent/blob/cd3cfbfb2f35dc76e591917e0e979fa086905dca/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-management-closeup-backend-coverage-20261215-v1.json): 164 files, 956 tests, 953 PASS / 3 SKIP / 0 FAIL, lines 82.38%, branches 82.38%, functions 84.49%; gates 75/78/78 unchanged. Three skips: opt-in real Runit off and two filesystem hardlink limitations. Bundled native Agent isolated Python contracts PASS.
- Frontend: 122/122 files, 807/807 distinct tests PASS; no pending or unresolved failures. Five disjoint batches and targeted test-only corrections retained all assertions. [Exact receipts](https://github.com/MichalMatu/PocketHost/blob/67a789ca5aca760eb82c8baf18e49803e5872c07/docs/QUALITY_GATES.md#15-december--management-and-termux-closeout). Six modified tests linted on final candidate.
- [Production build](https://github.com/MichalMatu/pockethost-a8-agent/blob/cd3cfbfb2f35dc76e591917e0e979fa086905dca/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-management-closeup-production-build-20261215-v1.json): exact final candidate `244ed527df464fb5a41395da39befcf672147c14`, admin TypeScript and Vite PASS; 53 assets, 2,119,401 bytes; changed-test ESLint 6/6 PASS. Final source after static gate differs only in six test files. The qualified candidate includes earlier source hardening after deployed LIVE and is NOT deployed during closeout.
- [Final LIVE readback](https://github.com/MichalMatu/pockethost-a8-agent/commit/cd3cfbfb2f35dc76e591917e0e979fa086905dca): unchanged deployed `36c76b208c4f921207fcacfd1b051f74ea7bdde0`, 20/20 routes, 8/8 management reads, gateway PASS, raw-origin 401, login OFF, three retained fixture IDs present, 4/9 services running, SSH running, MQTT and Cloudflare stopped. Process identities unchanged. No deployment, restart, package install or configuration mutation in final QA.
- Scope limits: no fresh install, physical reboot, external MQTT, new deployment or full browser acceptance; FR-04D independently OPEN. The source and runtime SHA must not be conflated.

## 13 December — FR-03 release

Foundation/source gates PASS; backend 153 files, 885 PASS / 3 SKIP, lines 83.16%, branches 81.72%, functions 85.65%; native Agent PASS. Frontend 116/116 files, 772 PASS / 0 unresolved FAIL. UX-LOCK 213/213, build, guarded deploy and final readback PASS. Historical runtime `dfcfb1eb86bfd2150f80541c2f737b27bd3e57a4`; [full evidence](FINAL_RELEASE_ACCEPTANCE.md#fr-03--release-gate-pass). No fresh install or whole-product certification. Knip Android advisory blocked; existing dev-only audit/React warnings documented.

## 12 December — Local Agent Integration MVP

LA-01–04 focused native/host/UI, retention and guarded deploy qualified within scope. Final UX-LOCK 211/211; owner accepted simplified layout. Actual private pairing/task/result passed 13 December with local/remote receipt and 2/2 counters. FR-01A focused format/admin types/UI [PASS](https://github.com/MichalMatu/local-agent/commit/0ffe837d50ac29849b6c0d04c34c37417036a788); merged as `106a27c3ff9287a9681dbc6171086f5adf679512`, deployed in FR-03. FR-01B [actual lifecycle/raw console PASS](https://github.com/MichalMatu/local-agent/commit/e168ad0320044001bc51ab268ba8cbbde25d7b71): Pause, Stop, Start, Resume, byte-exact log and 48 incremental bytes; protected process identities unchanged, both agents running and intake active. First attempt failed before mutation due to diagnostic PID parser, corrected independently. Full release QA passed in FR-03; no fresh install or old agent cutover certified.

## 12 December — CF-P03 production readiness

CLOSED_SCOPED; CF-P04/05 separately deferred.

## 12 December — CF-P02 named publication preflight

CLOSED_SCOPED / ACCEPTED; focused QA, owner UX, independent publication and guarded deploy. Exact evidence and limited Node/Python visual recapture retained in immutable register.

## 12 December — CF-P01 temporary HTTPS parity

CLOSED_SCOPED / ACCEPTED; 19/19 production, 4/4 Lab, 27 visual observations; Node/Python owner manual acceptance, Static real automated marker. Not full regression.

## 12 December — Recovery MVP closeout

R01–R05 CLOSED_SCOPED / DEPLOYED_SCOPED; physical reboot/crash not certified.

## 10 December Python onboarding release

254/254 test files, backend 827 PASS / 3 SKIP, coverage above threshold; guarded rollout PASS.

## F10–F12 scoped UX qualification

F10–F13b scoped QA/deploy/Lab evidence and limitations retained in immutable register.

## 9 December final release qualification

237 files, 1465 PASS / 3 SKIP; guarded deploy PASS.

## Final existing-code hardening — 9 December

Exact `4d7ace037339b3d0c6a3c310565498d2ad1e33a3`; 237/237 files, 1465 PASS / 3 SKIP, scoped deploy PASS; owner accepted CL-06/07.

## Sprint 4 closure — layered QA

Historical scoped evidence retained in immutable register.

## Sprint 5 closure — Traffic Analytics

Historical scoped evidence retained in immutable register.

## Engineering constraints

New production files: 24 KiB / 700 lines; test files: 32 KiB / 1200 lines; pinned oversized files must not grow. A8-only QA and exact SHA; no privileged host imports in browser; deployment is not QA. Release coverage: lines 75%, branches 78%, functions 78%; no lowered thresholds, test skips or UX-LOCK exceptions to force PASS.

## Sprint 6 closure — SQLite Studio

Historical scoped evidence retained in immutable register.

## Sprint 7 closure — Application Starters

Historical scoped evidence retained in immutable register.

## CF1 scoped QA and DEV deployment

Historical scoped evidence retained in immutable register.

## CF1 UX closeout — 2026-11-25

Historical scoped evidence retained in immutable register.
