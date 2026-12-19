---
status: active
owner: product
last_reviewed: 2026-12-19
purpose: Product direction, scoped acceptance and deferred work
---

# PocketHost — post-v1 roadmap

Only [Resume here](NEXT_STEPS.md#resume-here) orders work. The [handoff](HANDOFF_NEXT_CHAT.md) records A8 evidence. This page describes product scope and [historical decisions](https://github.com/MichalMatu/PocketHost/blob/e54b246b63299b4345da47bfdbb356c1a68e573e/docs/ROADMAP.md).

## Current state

CF-P01/02 accepted; CF-P03 closed scoped. CF-P04 migration and CF-P05 production acceptance are separate and deferred. Local Agent Integration MVP accepted. FR-01–03 deployed; FR-04D owner journey open, D3 physical acceptance deferred and P1 blocker for whole-product release. Management /closeup closed scoped. ST-01–04, CL-01–07, P01–08, U1–5 and demo retirement are closed scoped; ST-02R belongs to optional Companion/Shizuku.

## Next owner UX packet and remaining MVP work

1. For reproduced panel defects preserve UX-LOCK and reuse prior qualified checks. The Local Agent loading fix has a [separate guarded rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/b1e136a2ea1c1cb6a61ac93f381d13501f8cedd9).
2. Keep the remaining FR-04D owner journey distinct: Files, Terminal, monitoring, test-data recovery, real authenticated session and recovery. Reuse the scoped Static, Node and Python evidence.
3. FR-05 whole-product acceptance and physical clean-device qualification remain separate.
4. Python GitHub Update is manual and deployed scoped. The PhotoMap read-only branch/preview check passed, but no staged live project update or automatic apply was qualified. Do not infer a newer revision from a different SHA.
5. HLC P0 (00–04) and SSH Copy command accepted scoped. ULTRA FAST reused existing logical backup sizes and manual Node/Python release cleanup previews. Uniform totals and display-name rename are parked; portable export/import, duplication and automatic retention are separately gated. See [hosting lifecycle](HOSTING_LIFECYCLE_STORAGE.md).
6. Keep the authorized IleStoi trial local and synthetic, with no production data, domain changes or cutover. See [handoff](HANDOFF_NEXT_CHAT.md).

## Completed

Accepted private-LAN hosting includes Static, Node, trusted Python, owner panel, diagnostics and scoped recovery. See [MVP acceptance](MVP_EXECUTION_PLAN.md) and [quality evidence](QUALITY_GATES.md).

## Current feature — Termux capability catalog

Reuse the existing capability catalog and owner controls. No extra supervisors or generic service adoption.

### 1C — scoped integration presentation (CLOSED_SCOPED)

Accepted in scope; historical evidence retained above.

## Next work packages — one task per chat

The former per-chat limit is historical. Continue eligible rows from [Resume here](NEXT_STEPS.md#resume-here) in the same turn. Group the owner-selected fixes by surface; exact A8 verification before an owned standalone rollout. No full regression replay or docs-only deployment.

## Current owner-authorized work — Stabilization & Clean Baseline

Historical baseline closed in scope. Keep the accepted geometry, one workspace bar, one refresh action and service ownership gates.

### C0 — source/evidence inventory (initial pass complete; action-level qualification continues in C2)

Historical source and evidence inventory retained above.

### Execution order

Refresh the verified source and live baseline, verify the narrow delta, deploy once with rollback, then verify HTTP and unchanged protected services.

## Autonomous local continuation — 5 December

Historical operating decisions retained above. Current guard and approval requirements remain in [guarded iteration](DEV_ITERATION.md).

## Current owner-authorized work — GitHub and application onboarding

Use pinned source review and existing staging/deploy actions. Real automatic deployment, polling, webhook ingress and rollback are separate.

### Deferred — commercial GitHub integration

No new commercial or broader-account scope.

### Deferred — UX-LOCK refinement

No baseline movement, redesign or unrelated cleanup.

## Remaining feature scopes

S8 traffic qualified within scope; real traffic and S8B deferred. S9 selected import/ZIP and dependency inventory delivered; generic extraction deferred. S10 local monitoring delivered; external alerts gated. S11 fixture/mobile-source checks only for automatic actions. S12 Python deployed scoped; owner practical acceptance still open. Future non-HTTP Applications/workers, Laboratory, PHP, off-device Restic and broad endurance are separate. See [deferred sprints](DEFERRED_FEATURE_SPRINTS.md), [Cloudflare plan](CLOUDFLARE_ROADMAP.md) and [off-device backup plan](P1_OFF_DEVICE_RESTIC_PLAN.md).

## Deferred / separate owner scope

Remote owner access assessment is in the [queue](NEXT_STEPS.md#resume-here). Deployment remains subject to [panel limits](safety.md).

CF-P04/05, TeleDrive, email routing, purchased domains, reboot G3, standalone updater and physical acceptance, live public ingress or remote panel activation, Premium, off-device disaster recovery and external services. Do not alter live projects or protected services on routine consent.

## Cross-sprint acceptance

Keep exact scoped receipts and owner decisions distinct from full release, live recovery and reboot certification.
