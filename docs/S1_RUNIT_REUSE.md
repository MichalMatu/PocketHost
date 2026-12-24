---
status: historical-reference
owner: core
last_reviewed: 2026-12-24
purpose: Archived S1 termux-services design and qualification progression
---

# S1 — reuse upstream runit, do not build another supervisor

Historical record; retired from active reading. Full immutable S1/S2/S3/S4 progression (pre-v1 record retired). Current exact live evidence is in [handoff](HANDOFF_NEXT_CHAT.md), generic lifecycle contract in [Hosting Lifecycle](HOSTING_LIFECYCLE_STORAGE.md), and permissions in [safety](safety.md). This page never orders work.

## Open-source decision

Reuse official Termux runit and termux-services; no competing scheduler/supervisor. `sv` status and enablement are not proof of ownership, readiness or application identity. Discovery is read-only for unenrolled services; only an attested trusted creator may register its owned canonical unit and digest. Exact PID/start-ticks, source, service identity, port reservation and guarded recovery remain required. Protected external services, panel, Agent, SSH and tunnels are not implicitly adopted or stopped. Android reboot and general service enrollment remain separate qualifications.

Historical anchor index below; read corresponding archived sections for the full technical record.

## S1 implementation boundary

## Next increment — revocation on source drift

## S1 standalone service creator: a bounded first template

## S1 fixed Node.js and Python service templates

## S1/S2 archived-worker recovery contract (code complete, not qualified)

## Stage closure cases for interrupted operations

## S3 runit autostart readback (partial)

## S4 on-demand process observation (partial)

## S4 explicitly reviewed, durable-budget recovery (partial)

## S4 built-in worker heartbeat policy (partial readiness)

## S4 Node Hosting release-bound readiness and rollback navigation

## S4 cross-process recovery attempt exclusion (partial)

## S1/S2 delegated service ownership boundary (partial)

## S2 lifecycle command acknowledgement and post-operation ownership

## S1/S2 cross-process standalone lifecycle exclusion (partial)

## S2 archived worker log visibility (partial)

## S2 bounded retirement of archived worker definitions (partial)

## S1 verified Node project ownership deep link (partial)

## S1 owner-staged Python source (partial)

## S1 Python source review before owner activation (partial)

## S1/S2 Python source revision flow (partial)

## S1/S2 Python revision inventory and source restore (partial)

## Current incomplete acceptance points

## Invariants for next S1 slice
