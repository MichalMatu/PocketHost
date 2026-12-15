---
status: active
owner: core
last_reviewed: 2026-12-15
purpose: Owner-approved HLC direction and bounded implementation contract
---

# Hosting Lifecycle & Storage Management (HLC)

**HLC-00: architecture contract recorded. HLC-01: IN_PROGRESS (archive/restore source QA passed; permanent deletion review in progress).** Owner accepted the expanded HLC direction on 15 December. FAST FLOW / MVP FIRST / 80-20 / SIMPLICITY FIRST. This is a new bounded Hosting packet, not a reopening of the management/Termux closeout or authority for other roadmap work.

## Source baseline and reuse decisions

Audited source `95c60561a7cc45ec649fb0ebee8d9751567cfb79`. Last attested LIVE `36c76b208c4f921207fcacfd1b051f74ea7bdde0`; qualified post-LIVE candidate `244ed527df464fb5a41395da39befcf672147c14` is not deployed. Reconcile the complete delta and freshly attest A8 and queue before runtime work. Existing closeout evidence is preserved in [QUALITY_GATES](QUALITY_GATES.md).

| Existing implementation                                                                                                                                                                                     | Decision                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Static storage](../src/modules/host/site-fleet-storage.ts), [fleet host](../src/modules/host/site-fleet-host.ts)                                                                                           | Reuse immutable releases, historical selection, prune protection and owned-tree validation. Add reversible project archive.                                    |
| [Node retirement](../src/modules/host/node-project-retirement.ts), [Node runtime](../src/modules/host/node-runit-host.ts)                                                                                   | Reuse stopped-state admission, detach and lifecycle locks. Add verified restore/delete; keep rollback guards.                                                  |
| [Python retirement](../src/modules/host/python-project-retirement.ts), [Python runtime](../src/modules/host/python-project-runtime.ts)                                                                      | Reuse retirement receipts, stopped-state/port and unit ownership checks; preserve data compatibility checks.                                                   |
| [Node backup](../src/modules/host/node-project-backup-host.ts), [Restic adapter](../src/modules/host/termux-restic-admin.ts)                                                                                | Reuse native Restic invocation, verified inventory and staging. Node backup currently covers the owned Node root, not one project.                             |
| [Node migration proof](../src/modules/host/node-project-migration.ts), [payload](../src/modules/host/node-migration-payload.ts), [Python snapshots](../src/modules/host/python-data-snapshot.ts)            | Reuse manifests and verified data capture. Python snapshots are independently stored and size-bounded; do not silently drop them. No actual service migration. |
| [Central Backups](../apps/admin/src/app/termux/page.tsx), [Node panel](../apps/admin/src/app/projects/node-backup-panel.tsx), [Python panel](../apps/admin/src/app/projects/python/python-backup-panel.tsx) | Replace duplicate presentation incrementally with one scope-aware view, preserving existing system operations and honest status.                               |

External patterns: [Restic](https://restic.readthedocs.io/), [Backrest](https://github.com/garethgeorge/backrest), [Dokku](https://dokku.com/docs/), [SQLite Backup API](https://www.sqlite.org/backup.html). Existing [upstream review](UPSTREAM_REUSE_STRATEGY.md) and TermuxPanel MIT backup service at `0d6ce220885694e62707c9efd37a7af11afc3154` support selective reuse, not importing another panel, TAR engine, scheduler or Docker. No new dependency or upstream source import approved by this plan; review provenance/license before any copying.

## Shared contract

Use one feature-local Hosting Lifecycle service and common frontend components; small runtime adapters only where filesystem/runtime ownership, dependency preparation or data semantics differ. No generic framework, new DB, second supervisor, new CSS or broad refactor. Existing authoritative catalogs, IDs and disk layouts stay in place; derive unified inventory from them. Use runtime + immutable project ID as identity (not display name, path or port). A shared operation receipt records identity, expected revision, outcome and verified readback; unknown/partial results are not success and forbid blind replay. Keep the existing mutation queue, locks and ownership boundaries. Preserve protected services, independent tunnels and user data.

### Project lifecycle

- Archive: explicit stopped or verified never-provisioned project; no automatic stop, deletion or backup. Preserve source, releases, data, settings and relevant logs, including existing detached data roots; remove only owned active registration after verification. Retained archive is not an independent backup. Enumerate existing retired layouts read-only; partial retirements remain blocked, not automatically recovered.
- Restore archive: same ID and verified manifest, no overwrite or port collision; restore as stopped, no autostart execution, publication or DNS changes. Recreate owned runtime metadata with existing adapters; never blindly restore stale PID, supervisor state or old unit paths. Validate release/data compatibility and ownership before catalog activation. Existing archives that cannot be safely attested remain inspectable/manual, not silently moved.
- Delete: explicit irreversible confirmation with project name and exact revision; only stopped/draft or verified archived owned projects. Remove scoped project files, versions, runtime records and associated owned data as applicable; report incomplete cleanup accurately. Independent backups/snapshots remain separately managed. No automatic purge, no actual owner-project deletion in QA.
- Public access: do not detach/delete active publication implicitly. Require existing explicit publication action/verified absent binding; unresolved tunnel/ownership is HOLD. No WAN/DNS work in this packet.

### Releases

Immutable source releases; shared history with Active, Candidate, Last good, Previous good and stored states where applicable. Static can select a stored release today; Node/Python require preparation, compatibility and existing guarded switch/health checks before selecting an older release. Never restore database/data as part of code rollback. Keep active/candidate/rollback dependencies protected; manual deletion of eligible historical releases only. Current bounds (Static 16, Node/Python 12) are preserved until safe prune behavior is qualified; no automatic retention changes. Pinning and retention target (suggested 10) are P1, not policy in force.

### Backups and storage

One Restic engine, not necessarily one physical repository. Existing repositories and old snapshots remain readable; no relocation, conversion or automatic deletion. New project scope must be exact per runtime/project ID, with typed snapshot metadata/manifest linking code, releases, data, required config and dependency declarations. Distinguish full project, data-only, existing workspace/system and legacy aggregate Node backups; never relabel aggregate snapshots as project backups. Include archived projects in explicit backup scope where supported. Do not copy reproducible node_modules, venv/cache/build output unless required for a restorable release and verified; never capture transient locks, running PID metadata, repo/key recursively. Use offline verified data capture for MVP, preserve SQLite sidecars/consistency contracts; no automatic stop or live overwrite. Handle split source/data roots, restore staging and free-space bounds. Existing Python limits remain until a safe replacement is qualified. Separate restore-to-staging, verify and explicit restore-to-project; report staging as staging, not operational recovery. A local backup does not establish device-loss recovery.

### UX

Settings: one shared Project management section with Archive and Delete, existing confirmation primitive, minimal meaningful text. Deployments: one release inventory with contextual actions; no extra Versions top-level tab. Backups: same scope-aware project component in each runtime, filtered by ID. Central Backups & Recovery: Projects / System / Archived, preserve existing system/workspace facilities without misleading labels; one refresh and existing loading/feedback primitives, no redundant navigation. Archive restore is distinct from backup restore. No new theme. Preserve immutable UX-LOCK; record narrowly justified exact exceptions for requested shared components, never move baseline.

## Current HLC-01 checkpoint

**Source functional QA PASS_SCOPED; final changed-source quality gates pending. NOT_DEPLOYED.**

- Static archive/restore/delete and Node/Python retained inventory and draft restore: scoped fixture QA passed.
- Provisioned Python restore: [backend](https://github.com/MichalMatu/pockethost-a8-agent/commit/ec7b0a0f12317fe0a5f4a1c33de8eafa3fb4e572), [HTTP](https://github.com/MichalMatu/pockethost-a8-agent/commit/d604e21ab35ed75ec4ded898c9ced02780f3a1a3).
- Provisioned Node restore: [backend](https://github.com/MichalMatu/pockethost-a8-agent/commit/91d0f5d081a4c3981b10d22eae261f53019f1315), [HTTP V4](https://github.com/MichalMatu/pockethost-a8-agent/commit/769c64cd4ffee2bc4db5b969f6f14da4f1e432b8). Real isolated supervisor discovery and retained log inode/record across rotation verified.
- Exact reviewed deletion (draft, stopped and archived), independent backup preservation, stale approval and publication refusal: [archived HTTP](https://github.com/MichalMatu/pockethost-a8-agent/commit/165e6b05f75687beffeb0efc35d8f6766b39478e), [active draft HTTP](https://github.com/MichalMatu/pockethost-a8-agent/commit/50ff20baeca08dc67c15b9fe1b02cc41351d1a69), [stopped HTTP](https://github.com/MichalMatu/pockethost-a8-agent/commit/315acf579474f37e72bba4057ebaec566fd4a811), [Static API](https://github.com/MichalMatu/pockethost-a8-agent/commit/6c4f74d92d75d9e613b99311b39e8a1c4bbab226). Changed data/logs after detach require a new explicit archive review; no blind retry.
- Shared Project management: [Node/Python V2 (46/47)](https://github.com/MichalMatu/pockethost-a8-agent/commit/225257a76c0cb55009bd9ef88c7a3ba150de09ce), [V3 remaining test PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/168e3bf480d9d7949abb6234e77e87220639e963), [Static PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/858b8bf68820495c59119a76dd036c20d484312d). Archived projects in Backups & Recovery: [three focused UI files and admin types PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/4ee4838d9b907a1a200001c11c905b53f921aa00).
- Generated dependency symlinks are reviewed as opaque entries below verified Node release node_modules or Python release venv only; unlink without traversal; external targets remain untouched. Data/source/log links, foreign entries, hardlinks and exceeded inventory budgets remain refused. [backend types and three focused test files PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/e660c160fe7064304035edc2845ff5646a9b9e52). Hardlink fixture may skip when Android disallows creation.
- [A8 read-only tree audit](https://github.com/MichalMatu/pockethost-a8-agent/commit/120d6276094a6e947329670a0d428546ba3aa9a6): one active Static (6 entries), Node (9), Python (4); zero archives. No unsafe entries observed. Large real dependency trees, real retained projects and owner visual acceptance not qualified by this observation. Synthetic fixtures, not owner project deletion.
- Last functional candidate: `1ff9aafe8a16670afb9ef5e926a453801e3420b2`. LIVE remains `36c76b208c4f921207fcacfd1b051f74ea7bdde0` per task guards. Reconcile entire LIVE-to-candidate delta; final quality, visual and guarded rollout remain pending. HLC-02 not started. Earlier failed receipts remain in private execution history.

## Ordered work and gates

| Packet    | Scope                                                                                                                               |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| HLC-00    | Source audit, contract, reuse and scope decisions (recorded here). No runtime qualification.                                        |
| HLC-01 P0 | Bounded shared lifecycle; split archive/restore and delete into small execution tasks; exact fixture identity and protection tests. |
| HLC-02 P0 | Shared release inventory and safe selectable history/prune across runtimes.                                                         |
| HLC-03 P0 | Common per-project Restic contract, scope and staging/restore, preserve legacy access.                                              |
| HLC-04 P0 | Central and project backup/archive UX consolidation.                                                                                |
| HLC-05 P1 | Portable export/import using existing formats/proofs; no real migrations.                                                           |
| HLC-06 P1 | Storage usage, manual cleanup, keep-version and explicit retention policy.                                                          |
| HLC-07 P2 | Rename display name / duplicate with new ID and collision-safe stopped restore.                                                     |
| HLC-QA    | Mapped A8 tests and relevant visual checks for changed scope; guarded rollout and owner UX.                                         |

P0 first; P1/P2 only after value review, not automatic scope expansion. Before coding HLC-01 inspect exact root and nearest scoped AGENTS, current API contracts, split data/log roots, publication and restoration paths; resolve unknown invariants. Use existing registered A8 QA, small tasks, exact SHA receipts. Test only changed behavior: draft/stopped/archived lifecycle, collision and stale revision, protected/foreign ownership, interrupted operation, backup independence, restore stopped, release selection/prune, SQLite consistency, scope filtering and visual UX. Synthetic fixtures only, no physical operations or deletion of real projects. No full QA/coverage replay; no repeat of prior passed journeys. One coherent guarded rollout if compatible with qualified post-LIVE delta; source PASS is not deployment PASS.

Out of scope: FR-04D/FR-05, CF-P04/05, physical reboot/install, WAN/public admin, external backup, automatic cleanup/scheduler, Premium and actual migration. Stop on unknown authority, ownership, active publication or unreconciled guard. Standing scoped owner consent applies to routine necessary implementation/QA; no routine approval loops.
