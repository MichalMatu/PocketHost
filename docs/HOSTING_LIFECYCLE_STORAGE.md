---
status: reference
owner: core
last_reviewed: 2026-12-24
purpose: Hosting lifecycle and storage invariants, archived HLC evidence
---

# Hosting Lifecycle & Storage Management (HLC)

HLC-00–04 were qualified in scoped packets; historical evidence and ordered work are in the previous complete record (pre-v1 record retired). Latest live facts in [handoff](HANDOFF_NEXT_CHAT.md); no HLC changes authorized by reference notes. Current owner cutline is the two-service migration and Cloudflare cleanup in [Resume here](NEXT_STEPS.md#resume-here). Production data, migration stages, old source and recovery copies are not disposable DEV projects.

## Source baseline and reuse decisions

Reuse immutable runtime-specific source/data catalogs and owned retirement, release, backup and restore contracts. Shared UI/workflow must not collapse distinct runtime ownership, data consistency or backup scope. Historical source and reuse table (pre-v1 record retired).

## Shared contract

Use one feature-local Hosting Lifecycle service and common frontend components; small runtime adapters only where filesystem/runtime ownership, dependency preparation or data semantics differ. No generic framework, new DB, second supervisor, new CSS or broad refactor. Existing authoritative catalogs, IDs and disk layouts stay in place; derive unified inventory from them. Use runtime + immutable project ID as identity (not display name, path or port). A shared operation receipt records identity, expected revision, outcome and verified readback; unknown/partial results are not success and forbid blind replay. Keep the existing mutation queue, locks and ownership boundaries. Preserve protected services, independent tunnels and user data.

### Project lifecycle

- Archive: explicit stopped or verified never-provisioned project; no automatic stop, deletion or backup. Preserve source, releases, data, settings and relevant logs, including existing detached data roots; remove only owned active registration after verification. Retained archive is not an independent backup. Enumerate existing retired layouts read-only; partial retirements remain blocked, not automatically recovered.
- Restore archive: same ID and verified manifest, no overwrite or port collision; restore as stopped, no autostart execution, publication or DNS changes. Recreate owned runtime metadata with existing adapters; never blindly restore stale PID, supervisor state or old unit paths. Validate release/data compatibility and ownership before catalog activation. Existing archives that cannot be safely attested remain inspectable/manual, not silently moved.
- Delete: explicit irreversible confirmation with project name and exact revision; only stopped/draft or verified archived owned projects. Remove scoped project files, versions, runtime records and associated owned data as applicable; report incomplete cleanup accurately. Independent backups/snapshots remain separately managed. No automatic purge, no actual owner-project deletion in QA.
- Public access: do not detach/delete active publication implicitly. Require existing explicit publication action/verified absent binding; unresolved tunnel/ownership is HOLD. No implicit WAN/DNS work; only the separately authorized exact application migration may alter reviewed routes.

### Releases

Immutable source releases; shared history with Active, Candidate, Last good, Previous good and stored states where applicable. Static can select a stored release today; Node/Python require preparation, compatibility and existing guarded switch/health checks before selecting an older release. Never restore database/data as part of code rollback. Keep active/candidate/rollback dependencies protected; manual deletion of eligible historical releases only. Current bounds (Static 16, Node/Python 12) are preserved until safe prune behavior is qualified; no automatic retention changes. Pinning and retention target (suggested 10) are P1, not policy in force.

### Backups and storage

One Restic engine, not necessarily one physical repository. Existing repositories and old snapshots remain readable; no relocation, conversion or automatic deletion. New project scope must be exact per runtime/project ID, with typed snapshot metadata/manifest linking code, releases, data, required config and dependency declarations. Distinguish full project, data-only, existing workspace/system and legacy aggregate Node backups; never relabel aggregate snapshots as project backups. Include archived projects in explicit backup scope where supported. Do not copy reproducible node_modules, venv/cache/build output unless required for a restorable release and verified; never capture transient locks, running PID metadata, repo/key recursively. Use offline verified data capture for MVP, preserve SQLite sidecars/consistency contracts; no automatic stop or live overwrite. Handle split source/data roots, restore staging and free-space bounds. Existing Python limits remain until a safe replacement is qualified. Separate restore-to-staging, verify and explicit restore-to-project; report staging as staging, not operational recovery. A local backup does not establish device-loss recovery.

### UX

Settings: one shared Project management section with Archive only, existing confirmation primitive, minimal meaningful text. Static, Node and Python use the same user-facing flow: archive a stopped/draft project, then restore or permanently delete from Termux → Archives. Exact-name confirmation and reviewed revision are mandatory for permanent deletion. Existing direct-delete backend API compatibility is retained outside this panel flow until separately reviewed. Deployments: one release inventory with contextual actions; no extra Versions top-level tab. Backups: same scope-aware project component in each runtime, filtered by ID. Termux: one flat workspace bar with Archives (/archives), Project backups (/project-backups), System backups (/backups); no submenu. Preserve existing system/workspace facilities, one refresh and existing loading/feedback primitives. HLC-01 Project backups retains the existing aggregate Node scope; per-project Python backups remain in Hosting. HLC-03/04 scoped delivery evidence is in the archived record. Archive restore is distinct from backup restore. No new theme. Preserve immutable UX-LOCK; record narrowly justified exact exceptions for requested shared components, never move baseline.

Current actual multi-GB IleStoi/PhotoMap media exceeds ordinary bounded snapshot/backup contracts; approved local operator staging and consistency verification is not product backup certification. No blind live overwrite, reference deletion, data pruning or double full internal card copy. [Open validation register](VALIDATION_FOLLOWUPS.md#blocked-work).

Historical headings below preserve references to the full archived record; no reopening.

## Current HLC-01 checkpoint

## HLC-03 / HLC-04 checkpoint

## ULTRA FAST — value-first HLC continuation (16 December 2026)

## Ordered work and gates
