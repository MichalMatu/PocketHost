---
status: active
owner: core
last_reviewed: 2026-12-13
purpose: Short entrypoint for the scoped PocketHost MVP
---

# Start here

**Current: FR-01–FR-03 CLOSED / FR-04 CLEAN_INSTALL_PENDING.** Owner confirmed A8 Termux data/services disposable; no backup needed. Read [FR-04 runbook](FRESH_INSTALL_ACCEPTANCE.md) first. Both old queues reconciled; owner reports Termux/Boot removed, phone rebooted and USB debugging enabled; no further tasks to old A8 identities. Read [final release tracker](FINAL_RELEASE_ACCEPTANCE.md), [agent rules](../AGENTS.md), [handoff](HANDOFF_NEXT_CHAT.md), [quality evidence](QUALITY_GATES.md) and [architecture](ARCHITECTURE.md). Verified A8 LIVE `dfcfb1eb86bfd2150f80541c2f737b27bd3e57a4`: 885 backend PASS / 3 SKIP, 772 frontend PASS, UX-LOCK 213/213, production build, guarded deployment and final live readback PASS. Both agents running independently; File Manager protection and corrected pairing instruction verified. No legacy transport switch, cleanup or migration. Documentation-only closeout is not a new LIVE revision.

CF-P01/02 CLOSED_SCOPED / ACCEPTED; CF-P03 and R01–R05 CLOSED_SCOPED. CF-P04/05 deferred separate operations. Python F09 full regression 254/254 files, backend 827 PASS / 3 SKIP, coverage/build PASS at historical source. F10–F13b focused QA/deploy/Lab within scope. See [quality evidence](QUALITY_GATES.md) and [historical entrypoint](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/START_HERE.md).

Historical G0–G2, accepted browser UX, scoped Hosting, service lifecycle, backups and Python synthetic-data evidence retain recorded boundaries. Local backup is not off-device recovery. FR-04 owner reset authorized for selected A8 only; clean installation and test mutations follow the runbook. No off-device transfer needed. FR-05 remains separate. No new features, public admin, destructive tests or production migration.

Use [transport](LOCAL_AGENT_TERMUX.md), [guarded iteration](DEV_ITERATION.md) and [MVP scope](MVP_EXECUTION_PLAN.md). Verify fresh main, A8 LIVE, queue and ownership; preserve protected services, accepted UX and rollback.
