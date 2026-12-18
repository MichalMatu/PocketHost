---
status: active
owner: core
last_reviewed: 2026-12-18
purpose: Current PocketHost checkpoint and next bounded work
---

# PocketHost handoff

Read [AGENTS.md](../AGENTS.md) and [START_HERE.md](START_HERE.md). Resolve GitHub `main`, A8 LIVE and its paired queue independently. This is the last verified state, not a live health check. [Detailed 18 December evidence and earlier handoff](https://github.com/MichalMatu/PocketHost/blob/dec8c2f87d90174015ddbb27a047d97c884490a8/docs/HANDOFF_NEXT_CHAT.md) is immutable history; its earlier deployment holds no longer apply.

## Current A8 state

- Private DEV Standalone last served `05f474f593d2dcc5b3b273ffa9b712467ece937b` (18 December, 12:18 UTC). GitHub `main` is not that deployment source. Galaxy A8 Termux is paired to private `MichalMatu/pockethost-a8-agent:agent-control`. Keep that pairing. The paired Mac Test Lab provides scoped browser evidence; project builds and deploys run on A8.
- The owner restarted SSH once. The existing listener passed loopback/LAN readback; no settings, keys or ports changed during rollout. Do not replay old rollout tasks or restart protected services to check status.
- [Keyboard rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/316d45ec7c11d1fb055fa38acd94b77287f32522) deployed `c4f507a99a1c7f504c84b9a5b090761d7aaad3ed`; real Chrome verified catalog entry in Static, Node.js and Python, including Static Logs and browser Back. [Form rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/a7b9a108a03a82fac2bf3b202391bb50b521c967) qualified the copy increment against that serving revision and deployed the form revision. Mobile Chrome confirmed the Static and Python hints without writes or overflow. Both rollouts passed UX-LOCK 299 and preserved account mode, SSH/MQTT, active runtimes, releases, archives and backups.
- [Self-contained source recovery](https://github.com/MichalMatu/pockethost-a8-agent/commit/5097df287cccc961987cf04af1ea3ce2367d053a) restored both exact heads and their base in a new empty repository. The bundle stays on A8; it is not an off-device backup.

## Verified UX and scope

- The current panel has one Add project entry, explicit Static/Node/Python routes, GitHub as a source, common Deployments and Logs, safe recovery from unconfirmed responses, archive guidance and separate source/process/HTTP statuses. Desktop and mobile Chrome found a consistent relative order of shared workspace tabs and no horizontal page overflow. In the targeted Node sample, initially disabled tabs became available about 1.67 s later, not stuck.
- The real Chrome Static journey passed: Add project → starter → Create and start → Open hosted site. The private link returned exact synthetic HTML. Only test artifacts were stopped and archived; original catalog identities were unchanged.
- Chrome confirmed save-only Node.js and Python drafts: one creation each, no staged source or started application. Both were archived; original catalog identities were unchanged. On exact LIVE the [existing synthetic test audit](https://github.com/MichalMatu/pockethost-a8-agent/blob/355c832f0862015f1f509c226575f28fb8252610/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-python-synthetic-inventory-receipt-audit-20261218-v1.json) matched the already-passing fixture: configured Source requests GitHub inventory, displays a repository selector and makes no Python-project POST. The live browser probe did not forward its extra GitHub-account request; no live inventory readback is claimed.
- Python one-click launch applies to reviewed supported plans only. Do not retry unconfirmed preparation or relax package policy.

- The [real A8 Koszyk lifecycle](https://github.com/MichalMatu/pockethost-a8-agent/blob/e03889975675a189beee1ac0d17360dd226ff27c/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-python-koszyk-local-lifecycle-20261218-v1.json) passed private prepare, provision, start, exact release/port HTTP readiness and expected demo HTML. Only the dependency-free pinned test fixture was stopped and archived; the original catalog was unchanged. This is Python lifecycle evidence, not the full FR-04D fresh-install/owner acceptance.

- The [real A8 Pomodoro lifecycle](https://github.com/MichalMatu/pockethost-a8-agent/blob/552441ce119761df399e1e94363e528fbda1e806/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-node-pomodoro-local-lifecycle-20261218-v1.json) passed pinned source, host plan, Node start, exact release readiness and local demo HTML. Only the test fixture was stopped and archived; existing Node catalog and runtime identities were unchanged.

- [Node link wording](https://github.com/MichalMatu/pockethost-a8-agent/commit/9a1437674bc675115d2e498fbaf9f5c5139be445) passed guarded A8 rollout and [read-only Chrome](https://github.com/MichalMatu/local-agent/commit/0e2dca2a5afe2253887b5a904dfeed05d4d36aa8): “Open local address” before verified HTTP, “Open application” after. URL and actions unchanged.

## Next bounded work

1. Use live evidence to select a concrete defect; do not repeat already-passed focused checks. Do not repeat the Python inventory test unless its behavior changes.
2. Keep FR-04D owner-journey acceptance separate from the verified demo lifecycles. Fresh install, physical reboot and FR-05 are not certified here. No actual IleStoi/PhotoMap migration, public DNS change or production rollout is in scope.
3. For product changes, preflight exact clean LIVE, candidate/rollback SHA, pairing and protected services. Keep the existing UX-LOCK and ownership safeguards. Use focused QA and the guarded installer, then verify actual served source and protected inventories. No deployment for documentation changes. See [quality gates](QUALITY_GATES.md), [guarded iteration](DEV_ITERATION.md) and [Python hosting](PYTHON_HOSTING_PLAN.md).
