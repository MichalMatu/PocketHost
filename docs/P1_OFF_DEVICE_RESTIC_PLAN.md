---
status: local-export-closed-scoped
owner: core
last_reviewed: 2026-12-04
purpose: P1 off-device protection cutline, not approval to copy data
---

# P1 — Restic backup export and off-device protection

## 2A — local export MVP (CLOSED_SCOPED)

Owner-selected simple local export is implemented and deployed at `367e4a1`; owner accepted the Backups panel appearance on 2026-12-04. No new service, cloud, schedule or backup engine.

### Use

1. Backups → Scoped Node project backups → Create Node backup, or select an existing snapshot. In the existing trusted-LAN configuration the controls are enabled; no extra approval checkbox.
2. Snapshot row menu → Export creates an independent encrypted Restic archive `~/PocketHost-Backups/node-backup-<uuid>-<sha256>.tar`. File Manager → Termux Home → PocketHost-Backups → Download. The File Manager can also delete the archive file separately.
3. Row menu → Restore to staging restores the selected local snapshot to an isolated directory; live files are not replaced. Delete snapshot removes the selected snapshot after one confirmation and prunes unused repository data. The warning refers to the last listed snapshot (inventory capped at 40). Logical size is not unique disk use; actual reclaimed space depends on deduplication. No automatic retention.

### Scope and recovery

- Node release/source and project manifest data only; not runtime DB/uploads, dependency/build artifacts, processes, whole Termux or Android. Full Termux and workspace backups remain separate existing functions; their export is not implemented here.
- Native Restic copy, tree and repository checks, SHA-256 manifest, space check and atomic no-overwrite publication; the export directory and temporary staging are excluded from broad system backup scope. Only the exact archive download route bypasses the existing small-file transfer limit.
- Retain the existing repository password separately via an explicitly approved recovery method. It is not included in the archive; no new password workflow was added. For manual recovery in an isolated environment, verify the whole TAR SHA-256 against its filename, inspect safe archive member paths before extraction, verify extracted repository files against the manifest, run Restic integrity check with the separately retained password, then restore into a new staging directory and compare expected project hashes. No new live import/restore endpoint or whole-device recovery claim.
- Synthetic isolated native export/download/import/restore, hash comparison, corruption, partial publication, low-space and collision tests passed; synthetic deletion leaves other snapshots/export intact. A8 exact-source QA, UX-LOCK, build and guarded deployment PASS; final Mac Backups/Files 6/6 capture PASS, metadata only. See [current handoff](HANDOFF_NEXT_CHAT.md) for precise receipts. No real-data export/restore/deletion or external transfer performed by this sprint. Existing snapshot preserved.

2B optional microSD/USB destination is deferred: inspect available media read-only, approve a writable target, reuse this archive and verify a separately authorized copy/restore. Do not reopen 2A or start a security iteration merely to extend the plan.

## Verified baseline

- `NodeProjectBackupHost` backs up only the PocketHost-owned `PocketHost-NodeProjects` root into the encrypted local Restic repository at `~/.local/state/pockethost/node-restic/repo`. Its password file lives separately in `~/.local/state/pockethost/node-restic/password` and is required for recovery.
- On A8, a single owner-approved scoped encrypted snapshot and restore to isolated staging passed. This was **on-device only**, not disaster recovery. Browser Node backup operations are now enabled on the existing trusted LAN; live flag readback PASS at `367e4a1`. Never infer whole-device coverage, reboot readiness, or readiness of third-party apps.
- Current runtime processes, their identities and other Termux/Android data are **not** an off-device restore target.

## Future off-device delivery slices (deferred)

1. **P1-D1 — design (this document):** select one owner-approved destination and transfer method; define custody for the recovery password **separately** from the encrypted repository. No destination, credential, or network access is currently approved.
2. **P1-D2 — guarded implementation (pending):** offer an explicitly approved, one-shot encrypted repository copy. Restrict it to the exact local Restic repository, refuse symlinks/foreign roots, missing key, insufficient destination space, concurrent backup/prune/deploy or changed owner identity. No arbitrary shell input, automatic schedule, SSH/WAN or credential output. Implement a separate destination adapter only after its threat model and destination are fixed.
3. **P1-D3 — independent physical acceptance (pending fresh approval):** verify the copied repository with Restic at the destination, then restore **from that copy** into a new isolated staging directory. Verify all expected owned-project digests and file hashes, show snapshot identity and a bounded receipt. Leave running Node/Static source, runit and protected services unchanged.

## Non-negotiable recovery constraints

- Repository files may be copied only under a consistent, non-mutating Restic state. Never copy an in-flight repository or include the password file with the same backup payload.
- The owner must maintain a separate recoverable copy of the Restic password; without it an encrypted repository copy is not sufficient for recovery. Never publish secrets to GitHub, task payloads, logs, UI or chat.
- Reject an unverified destination or incomplete copy; do **not** mark a successful upload as a verified restore. Preserve the original on-device repository and snapshots until independent restore evidence exists.
- Restore only to staging, not into `PocketHost-NodeProjects`, another service, or a running application's directory. Do not auto-start a restored application.
- A8 panel/deployment health checks are not data-integrity evidence. Acceptance needs repository verification **and** independent file/digest verification.

## Owner decisions needed before execution

Approve the destination (e.g. removable offline media or a named authenticated remote target), storage/credential custody, whether network access is permitted, and one exact copy-plus-restore acceptance scope. Reboot, WAN, SSH, and physical recovery operations each require their own authorization.

**Status: 2A LOCAL EXPORT MVP CLOSED_SCOPED / OFF-DEVICE COPY NOT PERFORMED.** Hosting P0 functional acceptance and QA remain deferred independently.
