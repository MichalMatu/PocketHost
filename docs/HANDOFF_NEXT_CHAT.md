---
status: active
owner: core
last_reviewed: 2026-12-18
purpose: Current PocketHost checkpoint and next bounded work
---

# PocketHost handoff

Read [AGENTS.md](../AGENTS.md) and [START_HERE.md](START_HERE.md). Resolve GitHub `main`, A8 LIVE and its paired queue independently. This is the last verified state, not a live health check. [Detailed 18 December evidence and earlier handoff](https://github.com/MichalMatu/PocketHost/blob/dec8c2f87d90174015ddbb27a047d97c884490a8/docs/HANDOFF_NEXT_CHAT.md) is immutable history; its earlier deployment holds no longer apply.

## Current A8 state

- Private DEV Standalone last served `f5836acca799f071096a797af689c8b067c5bada` (18 December, 11:26 UTC). GitHub `main` is not that deployment source. Galaxy A8 Termux is paired to private `MichalMatu/pockethost-a8-agent:agent-control`. Keep that pairing. The paired Mac Test Lab provides scoped browser evidence; project builds and deploys run on A8.
- The owner restarted SSH once. The existing listener passed loopback/LAN readback; no settings, keys or ports changed during rollout. Do not replay old rollout tasks or restart protected services to check status.
- [Keyboard rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/316d45ec7c11d1fb055fa38acd94b77287f32522) deployed `c4f507a99a1c7f504c84b9a5b090761d7aaad3ed`; real Chrome verified catalog entry in Static, Node.js and Python, including Static Logs and browser Back. [Form rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/a7b9a108a03a82fac2bf3b202391bb50b521c967) qualified the copy increment against that serving revision and deployed the current SHA. Mobile Chrome confirmed the Static and Python hints without writes or overflow. Both rollouts passed UX-LOCK 299 and preserved account mode, SSH/MQTT, active runtimes, releases, archives and backups.
- [Self-contained source recovery](https://github.com/MichalMatu/pockethost-a8-agent/commit/5097df287cccc961987cf04af1ea3ce2367d053a) restored both exact heads and their base in a new empty repository. The bundle stays on A8; it is not an off-device backup.

## Verified UX and scope

- The current panel has one Add project entry, explicit Static/Node/Python routes, GitHub as a source, common Deployments and Logs, safe recovery from unconfirmed responses, archive guidance and separate source/process/HTTP statuses. Desktop and mobile Chrome found a consistent relative order of shared workspace tabs and no horizontal page overflow. In the targeted Node sample, initially disabled tabs became available about 1.67 s later, not stuck.
- The real Chrome Static journey passed: Add project → starter → Create and start → Open hosted site. The private link returned exact synthetic HTML. Only test artifacts were stopped and archived; original catalog identities were unchanged.
- Chrome confirmed save-only Node.js and Python drafts: one creation each, no staged source or started application. Both were archived; original catalog identities were unchanged. The strict test intercepted an auxiliary Python GitHub-account POST; controller flow is consistent with automatic repository inventory in Source, but the live operation name was not captured or forwarded. Draft behavior is verified; do not label that browser run an all-requests pass.
- Python pinned repository one-click launch is already [merged to main](https://github.com/MichalMatu/PocketHost/pull/9) and qualified on A8 for supported launch plans; Open application requires confirmed readiness. Unsupported package sets are not certified. Do not replay or manually reset the prior ChangeDetection.io preparation attempt or change the wheel policy as a workaround.

## Next bounded work

1. Use live evidence to select a concrete defect; do not repeat already-passed focused checks. If confirming the auxiliary Python request, isolate Source with a synthetic inventory response for the exact inspected operation, without another real project create or broader write allowance.
2. Keep the remaining Python fixture or FR-04D owner journey separately scoped. Fresh install, physical reboot and FR-05 are not certified here. No actual IleStoi/PhotoMap migration, public DNS change or production rollout is in scope.
3. For product changes, preflight exact clean LIVE, candidate/rollback SHA, pairing and protected services. Keep the existing UX-LOCK and ownership safeguards. Use focused QA and the guarded installer, then verify actual served source and protected inventories. No deployment for documentation changes. See [quality gates](QUALITY_GATES.md), [guarded iteration](DEV_ITERATION.md) and [Python hosting](PYTHON_HOSTING_PLAN.md).
