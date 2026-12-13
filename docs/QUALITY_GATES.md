---
status: active
owner: core
last_reviewed: 2026-12-13
purpose: Scoped quality evidence and final release gate status
---

# Quality gates

**Current:** Local Agent E2E_PASS / ACCEPTANCE_OPEN; FR-01–FR-03 IN_PROGRESS. Last guarded LIVE `92a7978232a54a4a059746d6dc694bea4d04427b` (fresh attestation pending). See [release tracker](FINAL_RELEASE_ACCEPTANCE.md). Detailed earlier receipts and limitations are preserved in [immutable quality register](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/QUALITY_GATES.md); this compact index is not a new PASS claim.

## 12 December — Local Agent Integration MVP

LA-01–04 focused native/host/UI, retention and guarded deploy qualified within scope. Final UX-LOCK 211/211; owner accepted simplified layout. Actual private pairing/task/result passed 13 December with local/remote receipt and 2/2 counters. Budget-fix candidate remains unqualified after exit 124 / memory limit; [receipt](https://github.com/MichalMatu/local-agent/blob/9f3dd510070b4bfa19e4907dffb447b6da8e00c6/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-la-pairing-budget-qa-20261213-v1.json), [new task](https://github.com/MichalMatu/local-agent/commit/0578e99154189c3a66e07527270c411f195a61e3), [handoff](HANDOFF_NEXT_CHAT.md#local-agent-integration-mvp--deployed-scoped). Managed lifecycle/raw console and full release QA open; no fresh install or old agent cutover certified.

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
