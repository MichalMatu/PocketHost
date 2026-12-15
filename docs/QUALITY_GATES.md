---
status: active
owner: core
last_reviewed: 2026-12-15
purpose: Scoped quality evidence and final release gate status
---

# Quality gates

**Current:** [handoff](HANDOFF_NEXT_CHAT.md). A8 LIVE `36c76b208c4f921207fcacfd1b051f74ea7bdde0`, management/Termux /closeup OPEN, FR-04D independently OPEN. Historical release coverage below is not current full regression.

## 15 December — management and Termux closeout

Owner accepted the final compact Runit screenshot. [Exact-head QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/2ec9868194dd2eb6a670b91014f37ba63daea7a6) admin types and seven UI files PASS, [LIVE](https://github.com/MichalMatu/pockethost-a8-agent/commit/104de206bf9fa178d2b38047583f0395896dbc79) UX-LOCK 253/253 PASS. Actual owned SSH lifecycle/autostart, synthetic key CRUD, MQTT loopback lifecycle and isolated roundtrip, prior navigation/HTTP and focused UI gates passed within scope. See [immutable sprint evidence](https://github.com/MichalMatu/PocketHost/blob/04d9169e980fb1b37e68736e1eebe33284cd6ecb/docs/HANDOFF_NEXT_CHAT.md). Final static/source, backend coverage (75/78/78), frontend regression and build PENDING. No actual external broker, reboot, reinstall or FR-04D completion claim.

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
