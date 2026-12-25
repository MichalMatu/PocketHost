# PocketHost — mandatory agent rules

## Owner direction — MVP first and scoped security

**23 December 23:43 CET cutline, verified closed 24 December 01:05 CET:** IleStoi/PhotoMap on A8, Cloudflare and scoped safe storage cleanup DONE. Pause all further product/DEV code, installation, feature, redesign or audit work until the owner gives new scope. [Closed queue and evidence](docs/NEXT_STEPS.md#resume-here). Docs-only does not deploy.

MVP FIRST / FAST FLOW / 80-20 / SIMPLICITY FIRST. Verified P0 auth/sensitive-path defects gate rollout; prior trusted LAN direction cannot override them. New security architecture or real access/account/credential/exposure/provider changes require owner scope. Reuse shared contracts and irreversible confirmations; no speculative gates, repeats or public admin.

FR-04D2 authorizes central single-owner login and optional private development mode ([contract](docs/PANEL_AUTH_MVP.md)); mode/credentials owner-controlled. No Agent account mutation or credential/session handling. Agent Console: actual MacBook `tail -f` source log, original order/timestamps, no omission/substitution or new token file.

Standing consent: scoped MVP code, mapped tests, docs and guarded deployment within current scope only; narrow UX-LOCK exceptions. Prior disposable DEV consent excludes production IleStoi, PhotoMap, references and backups; [safety](docs/safety.md#disposable-dev-projects-only). No unauthorized reset or irreversible operation. Prior full rules (pre-v1 record retired).

## Entry

[Start here](docs/START_HERE.md). Dot/Bridge read [autonomous work](docs/AUTONOMOUS_WORK.md), [safety](docs/safety.md), nearest scoped AGENTS.md, [Resume here](docs/NEXT_STEPS.md#resume-here) and [handoff](docs/HANDOFF_NEXT_CHAT.md). Only Resume here orders work; read the active row and relevant evidence. Public v1 main is the universal product source; Git commit identity and QA tooling differ from the still-running private Standalone. Never treat a public commit as deployed.

## Execution

- PocketHost is a universal product: code, docs and defaults are never tied to a specific owner device, phone model, account or network. Project code/tests/builds/deploy run through the paired device Local Agent selected by the active work mode ([agent modes](docs/agents/README.md)); device identity comes from the transport binding. Mac read-only [Test Lab](docs/TEST_LAB.md). No old executor/updater or device scheduler; Bridge wakes only in Dot mode. [Transport](docs/tooling/LOCAL_AGENT_FLOW.md), exact private receipts.
- Guarded exact source → QA → deploy → independent verify: clean checkout, owned PID/ticks, rollback, protected services, HTTP readback. Queue ≠ PASS; served readback ≠ functional QA. HOLD unknown/failed guard; no blind replay.
- Registered A8 QA `verify-changed.mjs --base=<verified-ancestor> --execute --approved-head=<exact-40-char-SHA> --approved-checks=<selected-categories>` and `--approved-test-files`. Necessary nondestructive lint/format/types/tests/builds/guarded deploy pre-authorized; `fast-flow.mjs` never tests. On terminal failure one narrow exact-SHA named-test diagnostic with read-only fixture, no deploy, not QA PASS.
- Docs-only Git Connector commit, no A8 QA/format/build/restart; explicit quality checkpoint may run requested static checks. Lab tooling separately qualified. No real data mutation, destructive/physical tests, reboot, protected/foreign services, WAN/DNS/Cloudflare, off-device transfers or independent Agent upgrades without distinct scope.

## FAST FLOW — owner direction (2026-12-05)

Mapped QA at exact SHA, use each PASS once; full regression/coverage/build only at explicit checkpoint. No duplicate test-all or automatic Git/CI hooks. Group coherent changes and reuse native controls/status/loading/errors/refresh across runtimes; defer low-value polish. [Workflow](docs/AUTONOMOUS_WORK.md) · [guarded iteration](docs/DEV_ITERATION.md#fast-flow--targeted-qa-by-default-5-december).

Publication is not a deploy gate: no unpublish, zero sessions or successful inventory required for guarded restart. Preserve owner/source/UX-LOCK/rollback/protected/HTTP guards and detached Quick Tunnel worker, protocol, IDs/URLs; never terminate/recreate worker or separately unpublish/republish.

## QA workspace and storage policy

Reuse QA checkout, incremental builds/dependencies. No per-test clone/archive of checkout, .git, dependencies or reproducible builds. Retain exact SHA, selected files, outcomes, diagnostics and unique unpublished work. Clean only disposable outputs after descendants exit and durable evidence. Preserve data, backups, rollback, owner work and protected services. Product archive/export ≠ QA archive; no cache/archive manager or scheduled cleanup.

## UX-LOCK — mandatory owner direction (2026-12-04)

The immutable v1 root pins the accepted protected source tree; no implicit baseline advancement. Earlier exact exceptions are closed and preserved only as regression fixtures. All historical protected paths remain frozen for future v1 work; new owner admission requires explicit reviewed scope. Existing source-signal and disclosure checks remain mandatory.

- Backend-first feature-local UI under `apps/admin/src/app/`, native components/theme. Dialog/Button/Input, shared UI/layouts, global CSS, navigation, refresh/loading, assets and dependency manifests/lockfile frozen unless exactly admitted. No custom CSS, inline styles, arbitrary Tailwind variants/values, important overrides, external UI, raw HTML/style injection or copied upstream frontend.
- Mandatory `scripts/quality/check-ux-lock.mjs` in changed-source planning, fast-flow, refresh and UI sync; no old live scripts, direct switch/HMR or guard/baseline/call-site/test edits to force PASS. HOLD fails; lock-only tooling does not restart.
- One horizontal workspace menu, flat siblings; actual secondary navigation within card/section only. Canonical routes, active states, shared primitives, one Refresh, no duplicates. One Runit diagnostic table with owner links, no Add Service/duplicate hosting, preserve identities/warnings/worker ops.
- One feature, one canonical location; no filler, duplicate text/badges/refresh or extra confirmations. Stable geometry, last verified same-scope refresh data, honest errors; mapped device tests and [visual regression](docs/DEV_ITERATION.md#ux-lock-after-accepted-closeout). No redesign/unrelated cleanup.

## Safety

External until verified owned; never stop/adopt/edit/recover protected/foreign services. Agent/SSH/tunnels independently protected. Hosted Node shares Termux UID (not sandboxed): trusted reviewed code only. Require owner authority or verified hosting token/policy. Preserve identity, execution/state checks; unknown/stale registry, unsafe paths/symlinks, missing auth or failed readback fail closed. Private HTTP only in admitted LAN, no public proxy/unsolicited shell. No unauthorized delete, upgrade, backup transfer, SSH/WAN/reboot. Runit sole supervisor, no competing watchdog/cron/scheduler; canonical lifecycle, boot/readiness/health/recovery, Agent and SSH workspaces.

## Product / acceptance

[Same normal panel and owner workflows](docs/PANEL_AUTH_MVP.md#remote-access-one-native-panel) via protected remote after both sign-ins as LAN. Retire limited pilot, not authentication. Shared bundle/hidden links/pilot do not prove [whole-panel acceptance](docs/REMOTE_PANEL_ACCEPTANCE.md).
Basic = generic Termux and independent Static/Node/Python Hosting, no hardcoded customer app. Pro/Companion/Shizuku, public admin and untrusted isolation separately scoped. READY_FOR_ACCEPTANCE ≠ ACCEPTED; historical G0–G2/UX/Hosting/Restic/lifecycle evidence scoped. Android reboot G3, device-loss/off-device restore, full public hosting, FR-05 and migration separate.
