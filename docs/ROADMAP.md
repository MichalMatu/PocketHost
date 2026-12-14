---
status: active
owner: product
last_reviewed: 2026-12-12
purpose: Ordered post-v1 backlog and scope boundaries
---

# PocketHost — post-v1 roadmap

[Complete earlier roadmap and decisions](https://github.com/MichalMatu/PocketHost/blob/7e44b688d29ec004f777152e1588bae37bdc8ec2/docs/ROADMAP.md). Older status snapshots are historical, not active instructions. Existing section anchors are retained.

## Current state

CF-P01/CF-P02 CLOSED_SCOPED / ACCEPTED; CF-P03 CLOSED_SCOPED. [Current handoff](HANDOFF_NEXT_CHAT.md). CF-P04 (one-time service migration) and CF-P05 (production acceptance) are DEFERRED / SEPARATE OWNER ASSIGNMENT; they do not block further development. No production cutover or full resilience certification implied.

**[Local Agent Integration MVP](LOCAL_AGENT_INTEGRATION_MVP.md): CLOSED_SCOPED / ACCEPTED.** [FR-01–FR-03](FINAL_RELEASE_ACCEPTANCE.md) CLOSED, qualified and deployed. [FR-04 Fresh Install](FRESH_INSTALL_ACCEPTANCE.md) READY_FOR_OWNER_RESET; owner elected discard of A8 Termux state, no backup, then clean user journey and FR-05 product acceptance. Fresh transport, no history migration. Proposed subsequent order: [Remote Panel Access MVP](CLOUDFLARE_ROADMAP.md#remote-panel-access-and-premium--future-owner-approved-scope); remaining grouped owner fixes; standalone installation/update; off-device backup and verified restore; GitHub Auto Deploy; monitoring/notifications; shared data tools and non-HTTP Applications/Laboratory; later Premium (managed remote panel and application subdomains) after distribution/security and provider-commercial prerequisites. Remote access is a separate future assignment, not part of active LA-01–LA-04. PHP, Companion/Shizuku and other speculative features remain optional. FAST FLOW, 80/20, shared UX and existing gates apply.

**ST-01–ST-04 CLOSED_SCOPED, 9 December 2026.** Final exact-source QA at 4d7ace0 (237/237 files, zero ESLint warnings), guarded deployment and scoped browser review passed; merged branch retirement passed, A8 ref synchronization and owner panel acceptance PASS; CL-01–07 CLOSED_SCOPED; ST-02R is deferred to Companion/Shizuku. No new development without a concrete owner-authorized next scope. [Current acceptance checklist](HANDOFF_NEXT_CHAT.md#final-clean-baseline-and-owner-acceptance--9-december).

Historical: **P01–P08, U1–U5 and Demo retirement CLOSED_SCOPED, 7 December 2026.** See [current handoff](HANDOFF_NEXT_CHAT.md), [latest exact evidence](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/checkpoints/2026-12-07-u1-u5-demo-closeout.md) and [earlier stabilization](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/checkpoints/2026-12-07-existing-code-closeout.md). Preserve immutable UX-LOCK and v1.0.0. Stop autonomous implementation; resume only for a new concrete owner request. No new full-product certification.

## Completed

- S1–S7 and CF1: closed scoped; prior owner public HTTPS acceptance and historical G0–G2 preserved.
- Final UX: broadly accepted by owner; frozen appearance, controls and shared foundations.
- P01 selected matching GitHub source; P02 static staging/path conflict; P03 Node backup lock; P04 File Manager response attestation; P05 traffic final flush; P06 Local Agent stop inventory guard; P07 local Cloudflare read/write correction. Seven focused QA and guarded deployment receipts.
- P08 evidence reconciliation and canonical documentation; no new runtime change.
- U1–U5 scoped micro-polish and MQTT lifecycle; dedicated Demo retired, preserved static/Node hosting and shared gateway verified.

## Current feature — Termux capability catalog

1A–1D closed scoped. Fixed catalog, package correlation, bounded read-only integration observations. Unsupported capabilities remain unknown.

### 1C — scoped integration presentation (CLOSED_SCOPED)

Existing Packages workspace; preserve controls, bounded GET and verified last successful result.

## Next work packages — one task per chat

2A local encrypted export/streaming download closed scoped. 2B removable storage optional, separate physical-write approval. A1 interrupted-operation recovery and A2 queue split remain deferred; A3 isolated terminal stop/reopen closed scoped.

## Current owner-authorized work — Stabilization & Clean Baseline

C0–C2 and C5 completed within scope; C3/C4 parked. Subsequent P01–P08 closed, not authority to expand MVP.

### C0 — source/evidence inventory (initial pass complete; action-level qualification continues in C2)

Historical C0 inventory; old snapshot-disabled status superseded by qualified offline backup and staging-only restore.

### Execution order

C1 measured A8 resource baseline; C2 narrowed summary polling; C5 usable review baseline. No speculative architecture, cache, queue or process changes.

## Autonomous local continuation — 5 December

Historical local scope completed or explicitly gated below. Preserve external Cloudflare tunnels, DNS/domain settings and independent services.

## Current owner-authorized work — GitHub and application onboarding

G1–G5 CLOSED_SCOPED / READY_FOR_OWNER_VISUAL_ACCEPTANCE: account/pinned import, requirements and lock preparation, Node release/data onboarding, real private BizPage activation and synthetic persistence. No public exposure or real customer-data acceptance. [Earlier evidence](HANDOFF_NEXT_CHAT.md#github-and-application-onboarding--g1g2-closeout).

### Deferred — commercial GitHub integration

GitHub App/OAuth, credential custody/rotation, multi-account and production transport only on new scope. Preserve existing token flow.

### Deferred — UX-LOCK refinement

No baseline changes or exceptions. Keep current appearance and existing shared controls.

## Remaining feature scopes

- S8: backend/UI deployed scoped, S8A/D scoped PASS, S8B deferred; representative real-project traffic adoption and broad visual detail still unqualified.
- S9: selected import, copy, ZIP preview/download and dependency inventory deployed scoped; generic extraction deferred.
- S10: local monitoring deployed scoped; external notification delivery gated.
- S11: A–B fixture PASS; actual webhook ingress and automatic apply gated.
- Node persistent-data backups and BM1–BM4B: offline capture, verification, staging-only restore and migration fixture qualified; owner visual, real-data recovery, live activation, key custody/off-device recovery separate.
- S12 Python Hosting: DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE on A8. See [Python Hosting plan](PYTHON_HOSTING_PLAN.md) and [release evidence](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/checkpoints/2026-12-10-python-hosting-release.md). PHP remains deferred.
- Future Applications: persistent non-HTTP Python/Node programs and workers, after Python Hosting qualification; separate scope.
- Future Laboratory: bounded one-shot code execution and experiments, after Applications; separate scope, distinct from developer Test Lab.
- CF1: static Quick Tunnel scoped acceptance; two-site continuity qualified, eight simultaneous live tunnels/endurance not certified. CF3: local setup and owner read/save accepted; P07 local file correction qualified. CF-P01/02 accepted; CF-P03 closed scoped; operational migration/production acceptance and broader recovery/endurance separately deferred.

See [deferred feature sprints](DEFERRED_FEATURE_SPRINTS.md), [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md), [backup plan](P1_OFF_DEVICE_RESTIC_PLAN.md).

## Deferred / separate owner scope

TeleDrive, email routing, purchased domains, physical reboot G3, standalone updater/clean-device acceptance, public ingress, off-device disaster recovery, external service operations, endurance and security sprint. Never alter protected services or real user data on routine consent.

## Cross-sprint acceptance

One coherent batch; fresh exact HEAD/live ownership and queue preflight, A8-only targeted QA, separate guarded deployment. Record terminal receipts and limitations, preserve history, no blind replay. No docs-only build or restart. See [FAST FLOW](DEV_ITERATION.md) and [handoff](HANDOFF_NEXT_CHAT.md).
