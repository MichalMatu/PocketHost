---
status: active
owner: product
last_reviewed: 2026-12-06
purpose: Ordered post-v1 sprint backlog and completion evidence
---

# PocketHost — post-v1 roadmap

**UX work package CLOSED_SCOPED / OWNER BROADLY ACCEPTED — 7 December 2026.** S1–S7 and CF1 remain closed. UX-LOCK qualified; capability catalog slices 1A–1D closed scoped.

One sprint at a time. Preserve the v1.0.0 tag, historical evidence and approval gates. Mark a sprint complete only with exact-source QA and required guarded deployment receipts. Never replay an unknown task.

## Current state

The owner accepted the current UX appearance and requested closure. The [current handoff](HANDOFF_NEXT_CHAT.md) records the exact final runtime, qualified tooling and receipts. UX-01–UX-07 were addressed in scoped iterations; the original comprehensive checklist remains historical in the [UX execution plan](UX_EXECUTION_PLAN.md). Full current-source aggregate regression and unobserved detail/interaction states are not newly certified. No further UX work is required for this accepted package; do not start a deferred sprint without owner direction.

## Completed

- [x] v1.0.0 — G0–G2 at `d2bacd0`; standalone installer source QA at `b8d67ba`.
- [x] S1 — Static Hosting lifecycle.
- [x] S2 — Simplify and remove unused code.
- [x] S3 — Performance measurement.
- [x] S4 — Architecture and test quality.
- [x] S5 — Traffic Analytics.
- [x] S6 — SQLite Studio.
- [x] S7 — Application Starters.
- [x] CF1 — Quick Tunnel publishing and scoped UX acceptance.
- [x] Final UX work package — scoped QA, build, guarded deployment, automated browser qualification and owner visual acceptance ([handoff](HANDOFF_NEXT_CHAT.md)).

Complete S1–S7 implementation and receipt details remain in the [previous roadmap at the immutable source revision](https://github.com/MichalMatu/PocketHost/blob/12850e758a7f695c745ca6d1e0014ba6ee3ee1e7/docs/ROADMAP.md). See [quality evidence](QUALITY_GATES.md) and [handoff](HANDOFF_NEXT_CHAT.md) for current acceptance. Clean-device installer/updater qualification remains deferred.

## Current feature — Termux capability catalog

- [x] UX-LOCK: immutable accepted UX baseline and mandatory source gate ([handoff](HANDOFF_NEXT_CHAT.md)).
- [x] 1A: fixed 14-candidate file-presence inventory, additive read-only API, exact A8 QA and guarded deployment.
- [x] 1B: package version correlation; exact A8 QA 13/13, owner SSH guarded Fast Flow PASS and independent A8 live acceptance at `cc388258`. Read-only API, no readiness inference, installation or new UI. See [handoff](HANDOFF_NEXT_CHAT.md).

### 1C — scoped integration presentation (CLOSED_SCOPED)

- Existing `/packages` workspace only: a compact read-only integration card alongside the existing software inventory, not another package manager, tab or navigation entry. Show the fixed integration name, executable evidence and correlated installed version; no duplicate general package table or install controls.
- Consume `/api/v1/termux-tools/capabilities/packages` via the route-owned bounded GET and existing header Refresh. Keep a last successful result during refresh/failure, distinguish not-detected, not-recorded, unavailable and unknown, and never label a detected executable or installed package as a ready service. Cloudcmd has no Termux package mapping.
- Feature-local parser and component in `apps/admin/src/app/termux/`; preserve existing package actions, backup/terminal reads and shared UI. No new dependencies, global styles or API mutations. Existing gateway default budget is five seconds; verify actual LAN GET contract before UI acceptance.
- Acceptance: mapped A8 package interaction tests (successful/invalid/unavailable/404 response, stale sample, refresh and section isolation), scoped lint/types/budgets, UX-LOCK, exact admin build and read-only Mac Test Lab before/after at 390/768/1440 including delayed refresh. No real install or unrelated service changes. Completed at live `fb73fe7`: scoped A8 QA, build, guarded deployment, before/after 3/3, delayed refresh 3/3 (700ms, 0px). See handoff for receipts, transient network/API failures and unqualified cases. No runtime changes needed for tooling/docs.

## Next work packages — one task per chat

Owner direction (2026-12-04): one coherent task per chat, then a checkpoint/handoff with exact source/live SHAs, receipts, limitations and the next task. Do not mix feature work packages or start the next one in the closing chat.

- [x] 2A — simple local backup export MVP, CLOSED_SCOPED: encrypted Node snapshot TAR in `~/PocketHost-Backups`, File Manager streaming download, Node snapshot table/menu, usable trusted-LAN controls and stable Full Termux card. Final live `367e4a1`; scoped QA/build/deploy and Mac 6/6 PASS. [Usage and limits](P1_OFF_DEVICE_RESTIC_PLAN.md), [receipts](HANDOFF_NEXT_CHAT.md). No real-data export/restore or off-device acceptance. Owner accepted latest Backups panel appearance on 2026-12-04.
- [ ] 2B — optional removable storage destination (separate chat): microSD/USB if present and writable; reuse the same export artifact, no new backup engine. Physical write/copy/restore acceptance requires distinct approval.
- [x] 1D — integration readiness, CLOSED_SCOPED: existing Packages catalog shows bounded read-only adapter evidence, not inferred service health. Exact live `d67f8d5`; scoped QA, build, guarded deployment and UX-LOCK PASS. Mac 3/3 before/after and 3/3 delayed refresh at the UI source `bf83f33`; backend-only correction qualified separately. Final concurrent sample: 5 Healthy / 3 Unknown, 8/8 independent ready, zero Not ready. Telemetry contention was addressed by the separate performance slice below; unimplemented integrations remain Unknown. No service starts/installs, new security or global UX changes. [Evidence and limits](HANDOFF_NEXT_CHAT.md).

- [x] Telemetry performance — CLOSED_SCOPED: nonblocking package observations, exact live `e147d95`, 10/10 QA, build, guarded deployment and UX-LOCK PASS. Concurrent catalog 8/8 Healthy, maximum 1113ms versus 4099ms before; standalone full telemetry 3054ms versus 3701ms. No change to readiness semantics or UI. [Evidence and remaining bounds](HANDOFF_NEXT_CHAT.md). Recommend keeping the present catalog for MVP and evaluating actual functional gaps in other modules before extending integrations.

- [x] Cross-module MVP functional audit — CLOSED_SCOPED at `90ab735` / live `e147d95`. Read-only preflight and metadata inventory: 9/10 HTTP 200, optional Shizuku unavailable. No new runtime changes. Findings A1–A7 and evidence boundaries in [handoff](HANDOFF_NEXT_CHAT.md#cross-module-mvp-functional-audit--closed_scoped-read-only). Recommended next independent slice: A1 Node interrupted-operation recovery; A3 terminal stop completion next; A2 queue contention only after fixture reproduction. Retain the current integration scope and UX.

- [x] A1 interrupted-operation recovery evaluation — CLOSED_SCOPED: three A8 preflight/isolated flock qualifications PASS; no existing stale lock. Automatic recovery implementation DEFERRED because shared native child lifetimes and partial-state reconciliation are not qualified. Retain current markers. [Evidence and manual reconciliation boundaries](HANDOFF_NEXT_CHAT.md#a1--node-interrupted-operation-recovery-evaluation-closed_scoped-implementation-deferred).
- [x] A3 — terminal stop completion, CLOSED_SCOPED at live `05e04b0`: bounded exit and loopback release verification, retained ownership on uncertain stop, scoped QA/build/UX-LOCK/deployment/readback PASS. Isolated child tests only; native ttyd/SSH lifecycle not newly exercised. [Evidence](HANDOFF_NEXT_CHAT.md#a3--terminal-stop-completion-closed_scoped).
- [x] A2 — queue-contention evaluation, CLOSED_SCOPED; implementation DEFERRED. A8 preflight and isolated real-adapter fixture PASS: four POSTs blocked during a synthetic 268ms hold, concurrent GET 200, FIFO/refusal recovery intact. Zero real backup or mutation operations. Full-scope backup conflicts and cross-operation dependencies make a general split unjustified for MVP without observed need. Live remains `05e04b0`. [Evidence and limitations](HANDOFF_NEXT_CHAT.md#a2--administrative-queue-contention-closed_scoped-implementation-deferred).

**Recommendation:** retain the accepted MVP; A1–A7 follow-up complete within recorded scope, no mandatory runtime change. Next optional concrete feature: 2B only when removable storage is present and needed, with separate physical-write approval. Otherwise stop adding scope; reopen A2 only on measured user impact.

## Current owner-authorized work — Stabilization & Clean Baseline

Owner direction (2026-12-05): gradually close existing functionality, simplify code and reduce measured resource use before expanding the product. The previously accepted private-LAN MVP and UX-LOCK remain intact. This is a new bounded stabilization scope, not approval for deferred feature sprints or physical/destructive operations.

### C0 — source/evidence inventory (initial pass complete; action-level qualification continues in C2)

Reviewed exact source `b71490550d888565cbe1eb746bc936c54e5bad60` (complete Git tree, 688 blobs; 18 admin plugin files, 87 host module files, 123 files under admin app). Cross-checked current handoff, historical checkpoints, architecture, navigation, module map, backup plan and quality records. Inspected route registration, Vite composition, Termux read/action dispatch, Node API/data snapshot implementation and UI, Local Agent read effects, file roots and integration catalog. Counts are directory inventory, not proof of reachability or functionality. Last A8 live evidence remains the A2 preflight/fixture recorded in the handoff; no new device task or full action-by-action source audit in this docs-only pass.

| Existing surface                           | Classification and closeout requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard / Monitoring                     | Existing bounded observations; measure idle/visible-page CPU, RSS, disk writes, process and CLI counts in C1. No extra collectors.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Static websites / creation / releases      | Prior owned lifecycle and isolated ZIP round-trip PASS; browser upload and complete current interaction coverage not established. Reuse disposable fixtures; no customer project mutation.                                                                                                                                                                                                                                                                                                                                                          |
| Node projects / source / build / lifecycle | Prior managed lifecycle PASS; A1 interruption recovery deferred, not implemented. Inspect current lifecycle and retained-data contracts; no automatic unlock or live crash test.                                                                                                                                                                                                                                                                                                                                                                    |
| Node persistent data / SQLite              | **Concrete partial implementation:** `NodeProjectDataSnapshots` implements bounded offline snapshot creation and staging restore, but `node-project-api.ts` returns `snapshotCreationEnabled: false`; `node-data-panel.tsx` only lists/verifies. Release Restic excludes mutable DB/uploads. Review existing offline proof, shared lifecycle serialization, consistency, bounded storage and UI contract before enabling any action. Reuse existing code, no second backup engine. SQLite is intentionally read-only, not an unfinished SQL editor. |
| Traffic Analytics                          | Collector/isolated fixture PASS; latest documented existing-project live snapshots missing. Read current observations first; verify normal-start adoption or disposable owned fixture without restarting existing applications.                                                                                                                                                                                                                                                                                                                     |
| Backups                                    | Local source export and synthetic native checks qualified; actual current real-data export/restore and full-system recovery not certified. Staging-only scope; physical/real-data actions separately approved.                                                                                                                                                                                                                                                                                                                                      |
| Terminal / SSH                             | A3 exact-source QA/deploy PASS; native ttyd browser stop/reopen on latest runtime not qualified. Check with disposable/owner-approved session, preserve independent SSH.                                                                                                                                                                                                                                                                                                                                                                            |
| Runit / health / autostart                 | Fixed owned worker lifecycle previously PASS. Dynamic inventory is not ownership; reboot qualification absent. Keep existing protected services; physical reboot separately approved.                                                                                                                                                                                                                                                                                                                                                               |
| Local Agent / Agents                       | Existing logs, control, API and diagnostics. Source candidate: summary GET runs every 5s on non-API tabs while raw console separately reads every 5s; both gate visible document and overlapping requests. Determine actual consumers and measure before narrowing reads; preserve full raw log fidelity, UX-LOCK and independent agent.                                                                                                                                                                                                            |
| Packages / integrations                    | Fixed inventory and bounded readiness qualified; unsupported adapters intentionally Unknown, not installed services. No installation to fill catalog.                                                                                                                                                                                                                                                                                                                                                                                               |
| Files                                      | Basic bounded CRUD and transfer implemented, general transfer 2 MiB / text 1 MiB by design; check real MVP need before broadening; backup download is separate streaming route.                                                                                                                                                                                                                                                                                                                                                                     |
| Android / Shizuku                          | Optional bridge previously HTTP 503; verify current state and distinguish missing companion from product defect. No permission grants/device changes without scope.                                                                                                                                                                                                                                                                                                                                                                                 |
| Cloudflare / MQTT / network / settings     | Keep existing scoped contracts and protected services. No new public routing, tunnel or auth changes.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Installation / updater                     | Standalone source tests exist; clean-device installation/update and physical reboot not qualified. Do not equate source QA with device acceptance.                                                                                                                                                                                                                                                                                                                                                                                                  |

### Execution order

- [x] C0 initial source/evidence inventory (this section). Record remaining action-level mapping as part of each C2 slice, not a second broad audit.
- [x] **C1 — A8 read-only resource baseline, CLOSED_SCOPED:** two terminal PASS receipts, exact live `05e04b0`, seven HTTP 200, panel RSS ~142 MiB and 70s CPU 2.33% own / 0.30% reaped children (one core), one observed history flush. Watchdog cost/PSS/browser load and whole-host endurance not qualified. [Evidence, limits and decision](HANDOFF_NEXT_CHAT.md#c1--a8-resource-baseline-closed_scoped). No runtime change.
- [x] **C2 — final bounded polish, CLOSED_SCOPED.** Local Agent summary polling limited to Overview/Tasks; raw console, manual refresh, controls and existing functionality retained. Exact source/live `046491e`, mapped A8 QA 4/4 categories (7 UI test files), guarded deployment and operational readback PASS. No deletion, redesign or new feature. [Final receipt](HANDOFF_NEXT_CHAT.md#final-polish--owner-review-baseline).
- **C3/C4 — parked until owner review.** No cleanup-by-deletion, dependency pruning, large-class restructuring, Vite replacement, telemetry-storage redesign, watchdog changes or additional profiling. Node mutable-data snapshot creation/restore activation and other known partial/unqualified functions remain intact, documented for the owner's review; do not extend or remove them now.
- [x] **C5 — usable owner review baseline, CLOSED_SCOPED / STOP.** Exact live `046491e`, healthy owned panel, protected services unchanged, changed-scope QA and UX-LOCK PASS. Existing C0/C1 and accepted historical evidence retained. No further autonomous tasks; owner hands-on review next. No claim of new full browser qualification, clean installation, reboot, off-device or production certification.

Keep UX-LOCK, trusted LAN, protected services and independent Local Agent unchanged. Preserve historical evidence and deferred S8–S12 / CF2, CF4–CF5. No real-data or physical operations. No repeated measurement or QA loops, no scope expansion. Unknown results HOLD for owner review; docs-only changes need no QA/build/restart.

## Autonomous local continuation — 5 December

Owner direction (2026-12-05): preserve both existing external Cloudflare tunnels (Raspberry Pi Zero and Samsung S20) and all domain/DNS settings. The owner identifies wreckscanner.pl and dlugostoi.pl as available for future reuse; this is not a DNS inventory or cutover authorization. PocketHost remains a general-purpose hosting panel; an optional future purchased-subdomain provider is a separate side idea, not a platform redesign. Defer real Cloudflare operations and CF2/CF4/CF5 until the owner returns to configure them. Proceed autonomously with bounded local work through Chat Bridge: S8, S9, S10, then fixture-only S11 and review of existing persistent-data backup contracts. Preserve all independent external services, no package installation, real webhook/notification delivery, real-data mutation, reboot or off-device transfer. One coherent batch at a time; FAST FLOW and UX-LOCK remain mandatory.

S8A passed; S8B deferred pending representative end-to-end benefit. S8C backend deployed and S8D scoped qualification passed; latency UI awaits a narrow UX-LOCK exception and real-project adoption remains unobserved. S9A source gap inventory is closed scoped; S9B.1 multi-file import and S9B.2 selected-file copy are deployed scoped with QA and Mac before/after PASS. S9B.3 bounded read-only ZIP preview is deployed scoped with QA and default-screen Mac PASS. S9B.4 selected-file ZIP download is deployed scoped with QA and default-screen Mac PASS. S9B.5 generic extraction is deferred after source review; S9C.1 inventory review is closed scoped; S9C.2 direct dependency rows are deployed scoped, with live detail visual qualification deferred (no single verified project). S10 is closed scoped; external notification delivery deferred; S11A–B fixture qualification is closed scoped. Node persistent-data backup implementation (called S12 in the backup checkpoint, not the original Python/PHP sprint) and follow-up SQLite image validation are deployed scoped; see [current handoff](HANDOFF_NEXT_CHAT.md). All subsequent local batches remain gated on prior evidence and scope. No Cloudflare configuration changes.

## Current owner-authorized work — GitHub and application onboarding

Owner direction (2026-12-06): finish the generic application onboarding MVP before
expanding GitHub authorization or commercial hardening. Preserve UX-LOCK, FAST
FLOW, trusted LAN, existing hosting contracts and independent services.

- [x] G1 — central GitHub integration, CLOSED_SCOPED: focused QA, guarded A8
      deployment and real-account acceptance PASS at `b98ed12`; 25 accessible
      repositories, private BizPage branch and pinned directory reads verified.
      [Acceptance receipt](https://github.com/MichalMatu/local-agent/commit/0b877a7bb9c6bca923910f1b086de78deedba38e).
      No token or source transfer. See [integration contract](GITHUB_INTEGRATION.md).
- [x] G2 — project import wizard, CLOSED_SCOPED: G2A pinned read-only analysis,
      G2B repository/branch/directory review, G2C compatible Node source draft
      import from GitHub, ZIP and folder. Exact scoped QA and guarded deployment
      PASS at `ca9b27e`; [receipts and limitations](HANDOFF_NEXT_CHAT.md#github-and-application-onboarding--g1g2-closeout).
      G5 subsequently passed real private source staging and BizPage API E2E.
      Real browser ZIP upload and browser visual acceptance remain unqualified.
      Unsupported source is reported, not treated as ready.
- [x] G3 — requirements manager: inspect manifests and lockfiles, review and
      edit declared dependencies, resolve compatible locks and install through the
      existing reviewed Node preparation flow.
  - [x] G3A — edit direct draft requirements and resolve compatible npm locks;
        exact-source focused QA and guarded A8 deployment PASS.
  - [x] G3B — explicit non-runnable import preparation for missing npm locks;
        retain staging and execution gates. Non-npm/entrypoint compatibility
        remains explicit, not automatic conversion.
- [x] G4 — Node application deployment: startup configuration, environment,
      allocated ports, persistent data and visible progress; reuse existing
      release, readiness and runit lifecycle contracts.
  - [x] G4A — guided preparation progress, scoped QA and deployment.
  - [x] G4B.1 — private data provisioning, scoped QA and deployment.
  - [x] G4B.2 — reviewed release-bound non-secret environment and data path.
- [x] G5 — CLOSED_SCOPED: real pinned private BizPage profile imported,
      npm lock resolved, source staged, dependencies installed, data provisioned,
      runit activation and functional persistence across restart PASS on A8.
      [Receipts and limits](HANDOFF_NEXT_CHAT.md#github-and-application-onboarding--g1g2-closeout).
      Synthetic records only, no publication or external actions. G1–G5
      functional MVP READY_FOR_OWNER_VISUAL_ACCEPTANCE; no new sprint implied.

### Deferred — commercial GitHub integration

- [ ] Add a convenient account authorization option (evaluate GitHub App
      versus OAuth/device flow for self-hosted installations); retain fine-grained
      PAT as a supported alternative.
- [ ] Improve credential custody, expiry/rotation and reconnection handling;
      qualify least-privilege access and production transport separately.
- [ ] Evaluate multi-account support only if required by the product.

### Deferred — UX-LOCK refinement

- [ ] After MVP, evaluate separating functional helper-library changes from
      frozen UI foundations. Preserve strict theme, layout, shared controls and
      notifications protection. Owner direction: keep the current guard and
      baseline unchanged for G1–G5.

Do not implement these deferred items during G1–G5. The current REST integration
is account-independent and does not require the GitHub CLI or Local Agent.
Commercial release qualification and any security sprint remain separate owner
decisions. Do not mix this work with automatic deployments or webhooks (S11).

## Remaining feature scopes

Retain the original dependencies and scope in [the feature backlog](DEFERRED_FEATURE_SPRINTS.md).

- [ ] S8 — HTTP performance and traffic latency (S8A PASS; S8B deferred; S8C backend and UI deployed scoped; visual review deferred; S8D scoped PASS, real-project adoption pending).
- [x] S9 — File Manager Pro and project dependencies (S9A closed scoped; S9B.1–4 deployed scoped; S9B.5 deferred; S9C deployed scoped, visual deferred).
- [x] S10 — Monitoring and optional notifications (local monitoring deployed scoped; S10B fixture PASS; external delivery deferred).
- [ ] S11 — GitHub Auto Deploy (S11A–B fixtures PASS; actual ingress and automatic apply gated).
- [x] Node persistent-data backups — checked offline capture, verification, staging-only restore and existing panel integration deployed scoped; live `2bf5e5b`; synthetic QA PASS, owner visual and real-data recovery acceptance pending.
- [x] Backup & Migration MVP — BM1–BM4B CLOSED_SCOPED, live `45db2497`; exact-source QA and guarded deployment PASS; Backups responsive read-only render checked, one small-control warning per viewport, Data detail visual deferred. Off-device recovery, key custody and live activation remain separate owner scope. [Evidence](DEFERRED_FEATURE_SPRINTS.md#backup--migration-mvp--owner-approved-6-december-closed_scoped--visual_review_partial).
- [ ] S12 — Python/PHP Hosting (gated).
- [x] CF3 — account setup deployed; owner real-account read and save/reload acceptance passed.
- [x] CF3 follow-ups — [token link, optional domain and precise status](CLOUDFLARE_ROADMAP.md#cf3-follow-ups--deployed-scoped), deployed with scoped QA and visual measurements; owner review pending.
- [ ] CF2, CF4–CF5 — [Cloudflare publishing](CLOUDFLARE_ROADMAP.md), with independent approval gates.

## Deferred / separate owner scope

TeleDrive (Telegram file transport), email routing, off-device disaster recovery, physical Android reboot G3, standalone updater/clean-device acceptance, extended endurance, public ingress, untrusted-code isolation and the security sprint remain optional separate decisions. Do not treat upstream cron/watchdog, process manager, backup commands or whole Express backend as adoption candidates. Preserve the trusted-LAN MVP, protected services, independent Local Agent and MIT notices for any copied source.

## Cross-sprint acceptance

One sprint at a time; preserve completed S1–S7 and CF1 and their existing evidence. Before each new runtime batch, inspect fresh main, actual A8 live SHA, pending tasks, nearest rules and both relevant source implementations. Separate exact-SHA scoped QA from guarded DEV deployment; document terminal receipts, baseline/limits and explicit NOT RUN/HOLD/deferred states. Reuse existing tests and avoid repeating passed scopes without relevant changes. Documentation-only updates do not run A8 tasks. See [upstream source audit](UPSTREAM_REUSE_STRATEGY.md) for rationale, and [handoff](HANDOFF_NEXT_CHAT.md) for resume.
