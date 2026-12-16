---
status: active
owner: product
last_reviewed: 2026-12-16
purpose: Ordered post-v1 backlog and scope boundaries
---

# PocketHost — post-v1 roadmap

[Complete earlier roadmap and decisions](https://github.com/MichalMatu/PocketHost/blob/7e44b688d29ec004f777152e1588bae37bdc8ec2/docs/ROADMAP.md). Older status snapshots are historical, not active instructions. Existing section anchors are retained.

## Current state

CF-P01/CF-P02 CLOSED_SCOPED / ACCEPTED; CF-P03 CLOSED_SCOPED. [Current handoff](HANDOFF_NEXT_CHAT.md). CF-P04 (one-time service migration) and CF-P05 (production acceptance) are DEFERRED / SEPARATE OWNER ASSIGNMENT; they do not block further development. No production cutover or full resilience certification implied.

**[Local Agent Integration MVP](LOCAL_AGENT_INTEGRATION_MVP.md): CLOSED_SCOPED / ACCEPTED.** [FR-01–03](FINAL_RELEASE_ACCEPTANCE.md) deployed; [FR-04](FRESH_INSTALL_ACCEPTANCE.md) D1/D2 deployed, owner journey OPEN. D3 physical DEFERRED_BY_OWNER / NOT_RUN / P1 release blocker. FR-05 separate. Management/Termux /closeup CLOSED_SCOPED. [Handoff](HANDOFF_NEXT_CHAT.md), [quality receipts](QUALITY_GATES.md).

**ST-01–ST-04, CL-01–07, P01–P08, U1–U5 and Demo retirement CLOSED_SCOPED.** ST-02R deferred to Companion/Shizuku. [Immutable evidence and decisions](https://github.com/MichalMatu/PocketHost/blob/67a789ca5aca760eb82c8baf18e49803e5872c07/docs/ROADMAP.md#current-state). Preserve UX-LOCK and v1.0.0; no new scope without owner assignment.

## Next owner UX packet and remaining MVP work

**GitHub Update practical live check — PASS_COMPONENTS_NO_STAGED_PHOTOMAP (16 December 2026).** [A8 read-only result](https://github.com/MichalMatu/pockethost-a8-agent/commit/d0dc9611bc916366782d614ea22dedf2590636f9), task `pockethost-github-update-live-readback-20261216-v1`, exact LIVE `05c1906acd143277fea209e8ad7b79890d18ba2c`. Existing configured GitHub account returned two branches (complete inventory) for `MichalMatu/photomap`; main matched independently observed `d7c46ba6bd6a6c6677e7c5a90ca1cd3ff8f6413f`. Real pinned Python preview returned 850 files, 4,446,893 bytes and a detected entrypoint. Catalog and panel identity unchanged. No staged Python projects were present, so the real staged-commit comparison and browser interaction were not exercised on LIVE; those paths are covered only by focused fixture QA. No staging, execution, deployment, account mutation or new test environment. End this read-only qualification; further real-project lifecycle testing requires a staged project and owner scope. Auto Deploy remains gated. No pending task.

**GitHub Update / S11 manual increment — DEPLOYED_SCOPED (16 December 2026).** A8 LIVE `05c1906acd143277fea209e8ad7b79890d18ba2c`; [focused QA PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/7ce86e2c571ff0373d149011b50c2275e0de20e5) (format, admin types, GitHub account and Python interaction files), [guarded rollout PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/ee21e15c95aa2f96e2eec079f1b3119dc650c037) (UX-LOCK 277 paths, local/LAN modules and release/archive/backup readbacks, unchanged protected services and hosting). Python Source supports explicit branch-head checks for the staged repository/directory and pinned review of a different SHA, with unchanged commit reported as such. Existing Node manual public GitHub update reused. Branch is not persisted; Python configuration review remains required before staging. Static unchanged. At rollout no live GitHub account call was qualified; subsequent read-only branch and preview evidence is recorded above. Real application update, automatic apply, polling, webhook and automatic rollback remain unqualified. Owner visual/manual acceptance pending. S11 automatic apply remains separately gated: requires explicit per-project source binding and configuration preservation, unattended execution policy, durable deduplication and recovery/rollback qualification. Do not treat this as automatic deployment. No pending task, no docs-only rollout.

**GitHub Update / S11 manual increment (owner continuation, 16 December):** Node already checks public GitHub updates against verified staged files; reuse existing stage/deploy flow. Python staged releases retain repository, commit and directory but not branch. Add explicit read-only branch check in existing Source workspace, compare selected branch SHA with staged commit, and reuse pinned source review for a different SHA in the same repository/directory. A different commit is not proven newer; do not infer branch or fast-forward. Existing configuration must be reviewed before staging; no automatic configuration carryover or deployment, no actual project mutation. Static source ZIP/folder path unchanged. No new backend, polling, webhook, token handling, worker or external exposure. Focused A8 QA and guarded rollout subsequently passed (current checkpoint); automatic apply remains a separate decision.

**ULTRA FAST batch 1 — DEPLOYED_SCOPED (16 December 2026).** A8 LIVE `8c9fd669041bd224b2cde587389f90f35fed6c0e`; [focused QA PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/1ae18cc4feee71156a338a84b2b58f0e27227138) (format, admin types, two focused UI files; first attempt format-only failure corrected), [guarded rollout PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/347253ad7ef1aca7282692fb9127b1ab021c7337) (UX-LOCK 277 paths, local/LAN modules and release/archive/backup readbacks, unchanged protected services and hosting). UF-02 DONE_REUSE_SCOPED: existing logical size clarified; unknown and zero distinct. UF-03 DONE_REUSE_SCOPED: existing manual cleanup, reviewed Node/Python release file-data size before deletion; no new mutation. Owner visual acceptance of this batch pending. No actual deletion or backup mutation, broad regression or admin lint run. UF-01 PARTIAL_REUSE / PARKED: existing Static active and per-release sizes, Node bounded data summary and snapshot sizes cover the cheap portion; Node candidate inventory carries no byte totals, Python release inventory and inspected release do not expose comparable totals. Complete uniform total would need new measured data/release contracts and bounded accounting across the three layouts; do not sum overlapping scopes or reuse deletion review for polling. UF-04 PARKED_VALUE_COST: existing catalog create/record flows use immutable IDs, but no existing rename mutation in any runtime API; requires three owned catalog mutation paths, validation/locking, frontend and identity/receipt tests. Not a cheap label change; do not implement without renewed priority. HLC-05 remains deferred by owner. No pending task, no docs-only rollout. Stop further expansion pending owner review of deployed batch and whether the remaining cost is worthwhile.

**ULTRA FAST execution authorized by owner (16 December):** prioritize reuse, minimal coherent batches. Source review confirms Static active source/release byte counts already visible; Node Data already reports bounded total/category bytes; full-project backup table already renders optional Restic logicalBytes; Python legacy snapshot sizes and project deletion review sizes already visible. UF-02 reuse with explicit logical-size label (unknown remains unknown); UF-03 reuse manual controls, add existing reviewed file-data size to the Node/Python release confirmation. Static release rows already display size; no duplicate control. UF-01 partial reuse only, full project/all-releases and Python data total still open: no cheap uniform size contract established, do not introduce a repeated scan or repurpose destructive review as routine polling. UF-04 no existing rename mutation found in the three catalog APIs; audit name dependencies before adding a minimal update, do not rename paths or rewrite identity. First source batch subsequently passed focused QA and rollout (current checkpoint); no automatic cleanup, export/import, duplication or new dependencies.

**ULTRA FAST planning update (16 December):** owner explicitly deferred HLC-05 portable export/import (no device migration planned) and requested value-first minimum-effort deployments. [New ordered plan](HOSTING_LIFECYCLE_STORAGE.md#ultra-fast--value-first-hlc-continuation-16-december-2026): UF-01 project/data/release size readout → UF-02 existing backup logical size display → UF-03 reuse manual cleanup controls → UF-04 display-name-only rename if cheap. Automatic retention and duplication parked; no separate migration or broad refactor. Plan subsequently executed in the scoped first batch (current checkpoint). P0 remains accepted.

**HLC-03/04 and SSH Copy command CLOSED_SCOPED / ACCEPTED (16 December 2026).** Owner explicitly accepted the requested visual/interface and clipboard review on the deployed A8 version `d8d0e15e810abbb465fb932f6c85635fa74ef8c4`. Acceptance is owner-reported; no independent browser clipboard recording or live backup capture/restore was performed. P0 HLC-00–04 complete in scoped qualification. Existing test/deployment receipts and deferred full regression, real-data recovery and Mac SSH authentication limitations remain unchanged. P1/P2 (HLC-05 portable import/export, HLC-06 storage cleanup/retention, HLC-07 rename/duplicate) remain optional and require a separate value/priority decision before implementation. No active Local Agent task; no docs-only rollout.

**SSH Copy command deployment evidence (2026-12-16; subsequently accepted by owner).** A8 LIVE `d8d0e15e810abbb465fb932f6c85635fa74ef8c4`; [focused QA PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/8468ac1fbbbb23330f8ef9b0e3db5f45124ac9c5) (format, admin types, service-detail UI including native/missing/rejected/failed clipboard cases), [guarded rollout PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/a032d42321e0f9f5249f1f61415233f9ca5222a2) (UX-LOCK 277 paths, exact source, owned panel, local/LAN API and protected service readbacks). Uses the existing visible command selection as fallback; no permission, key, backend or dependency changes. At deployment, independent browser clipboard verification was NOT_RUN; owner subsequently accepted the requested interface and clipboard review (above). Mac public-key login remains unqualified; no SSH configuration change authorized. All current implementation and deployment work completed in scoped qualification; stop autonomous tasks pending P1/P2 value review. No docs-only rollout.

**HLC-03/04 deployment evidence (2026-12-16; subsequently accepted by owner).** A8 LIVE `81e12baad55a9b23f5866cd6cd29c2ad6f40124c`, documentation-only successor of qualified functional source `102850cf3e3eb0c8753a9f457f13dbde70a93f5b`. [SSH recovery PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/fd9c25680e4bed6adf68ace331590d014c0d3079), [guarded deployment V2 PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/e721098c9e4ff17e7345792d99924bf404318d11): UX-LOCK 277 paths; exact owned source, panel/account, local/LAN release/archive and central/scoped backup inventory readbacks for all three runtimes; protected SSH/MQTT and hosting inventory unchanged. No lifecycle mutation. V1 SSH listener failure and rollback below are historical, superseded by owner restart and V2. No live backup capture/stage, Mac SSH authentication or broad regression certified; owner visual acceptance subsequently recorded above. SSH Copy command correction subsequently deployed (see above); owner acceptance recorded above; value decision before P1/P2 remains. No repeat passed QA or docs-only deployment.

**Historical SSH copy-command defect (owner reported 16 December): fixed and deployed; owner acceptance recorded (see above).** Services > SSH > Copy command on the private HTTP LAN panel fails and displays “Copy the command manually.” `apps/admin/src/app/termux/ssh-server-panel.tsx` uses only `navigator.clipboard.writeText`, which may be unavailable in an insecure HTTP context. Confirm cause; reuse any existing shared copy helper or add a minimal user-gesture clipboard fallback for this command (no permissions/security changes or new dependency). Show success only when copying succeeds; retain selectable text and honest failure feedback. Focused UI tests for unavailable/rejected Clipboard API and fallback; real LAN HTTP manual acceptance. Separate small correction after HLC-03/04 rollout, not a blocker for backup implementation.

Recommended order for planning, not automatic implementation authority:

1. Owner-approved [Hosting Lifecycle & Storage Management (HLC)](HOSTING_LIFECYCLE_STORAGE.md): HLC-00 contract recorded, HLC-01 CLOSED_SCOPED / ACCEPTED; scoped quality, rollout and owner visual acceptance PASS. HLC-02 CLOSED_SCOPED / ACCEPTED. Group shared Archive/Restore/Delete, releases and backups; reuse 15 December closeout evidence, only mapped delta QA and visual checks. P0 first; P1/P2 subject to value review. No speculative polish.
2. HLC-01 guarded rollout complete; last verified LIVE `ffbcac78571023262957839f382e1fcd37fdafc9` after scoped shared refresh QA and rollout PASS. Owner visual acceptance recorded 16 December; heavy testing and extended checks deferred by owner to later qualification. HLC-02 implementation authorized by owner continuation on 16 December; shared release presentation and Python/Node stored selection passed scoped QA. Manual release prune completed following the [reuse review](https://github.com/MichalMatu/pockethost-a8-agent/commit/2e9e0a60c4d539894c1a249f4a9ad08b899eee00). HLC-02 guarded rollout PASS; A8 LIVE `ee9557745c6a4b860007e58686154cde06e730cd`. Owner visual acceptance recorded 16 December; [exact deployment receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/c7ffb8869d462ff5b3db6deffcc330ee4b52261c). Full evidence and scoped limitations in the HLC checkpoint. HLC-03/04 follow in recorded order, P1/P2 subject to value review. No extra regression or deployment for documentation-only changes.
3. FR-04D, separately resumed: existing Python fixture actual lifecycle, File Manager, Terminal, monitoring, bounded test-data backup/restore. Real authenticated production session and password recovery remain unqualified; do not replay accepted Static/Node. Physical qualification deferred; no reset/reinstall.
4. FR-05 whole-product acceptance as a separate owner scope; preserve tracked physical/recovery gaps, no retroactive reclassification of scoped MVP evidence.
5. [Remote Panel Access MVP](CLOUDFLARE_ROADMAP.md#remote-panel-access-and-premium--future-owner-approved-scope), separate scope with authenticated remote ingress; no public admin during UX work.
6. Standalone installer/updater and clean distribution acceptance; then off-device backup/verified recovery. Distinguish from qualified local fixture restore and earlier scoped install steps.
7. Real GitHub Auto Deploy integration (S11 fixture PASS); optional external monitoring/notification delivery, remaining file/data tools only where needed.
8. Non-HTTP Applications (persistent Node/Python workers), then Laboratory (bounded one-shot execution), if owner prioritizes. Premium managed remote access/subdomains later; no billing or infrastructure now.

CF-P04/05 migration and real production acceptance, external MQTT, physical reboot/endurance, PHP and other optional feature scopes remain separate and deferred. Only the accepted HLC packet is active; remaining owner UX observations and other roadmap scopes are separate. No repeat of /closeup on new chat entry.

## Completed

- S1–S7 and CF1: closed scoped; prior owner public HTTPS acceptance and historical G0–G2 preserved.
- Final UX: broadly accepted by owner; frozen appearance, controls and shared foundations.
- P01–P08 and U1–U5: scoped corrections, evidence reconciliation, MQTT lifecycle and Demo retirement; preserved hosting and gateway. [Prior details](https://github.com/MichalMatu/PocketHost/blob/67a789ca5aca760eb82c8baf18e49803e5872c07/docs/ROADMAP.md#completed).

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
