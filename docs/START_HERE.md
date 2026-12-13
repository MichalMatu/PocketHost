---
status: active
owner: core
last_reviewed: 2026-12-13
purpose: Short entrypoint for the scoped PocketHost MVP
---

# Start here

**Current: FR-01–FR-03 IN_PROGRESS.** Read [final release tracker](FINAL_RELEASE_ACCEPTANCE.md), [agent rules](../AGENTS.md), [handoff](HANDOFF_NEXT_CHAT.md), [quality evidence](QUALITY_GATES.md) and [architecture](ARCHITECTURE.md). Last verified A8 LIVE `92a7978232a54a4a059746d6dc694bea4d04427b` (fresh lifecycle preflight PASS). Real managed Agent pairing/task/result, budget-fix focused QA, actual lifecycle and raw console PASS. Budget fix merged; deployment pending. FR-02 file boundary hardening and audit QA open. No old transport switch, cleanup or migration.

CF-P01/02 CLOSED_SCOPED / ACCEPTED; CF-P03 and R01–R05 CLOSED_SCOPED. CF-P04/05 deferred separate operations. Python F09 full regression 254/254 files, backend 827 PASS / 3 SKIP, coverage/build PASS at historical source. F10–F13b focused QA/deploy/Lab within scope. See [quality evidence](QUALITY_GATES.md) and [historical entrypoint](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/START_HERE.md).

Historical G0–G2, accepted browser UX, scoped Hosting, service lifecycle, backups and Python synthetic-data evidence retain recorded boundaries. Local backup is not off-device recovery. Fresh physical Termux install and product acceptance (FR-04/05) are separate, not yet authorized. No new features, public admin, destructive tests or production migration.

Use [transport](LOCAL_AGENT_TERMUX.md), [guarded iteration](DEV_ITERATION.md) and [MVP scope](MVP_EXECUTION_PLAN.md). Verify fresh main, A8 LIVE, queue and ownership; preserve protected services, accepted UX and rollback.
