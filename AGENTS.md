# PocketHost — mandatory agent rules

## P0 OWNER DIRECTION — TRUSTED PRIVATE LAN; SECURITY LATER (2026-11-20)

MVP FIRST / FAST FLOW / 80-20 / SIMPLICITY FIRST. Trusted private LAN. Authentication, extra security gates, redaction, audits, proxy/tunnel protections or other defensive architecture require separate owner scope. Reuse existing contracts, fix shared causes once, preserve irreversible-action confirmations. No redundant gates, repeated passed QA, speculative abstractions, unrelated redesign or public admin.

FR-04D2 explicitly authorized central single-owner login and optional private development mode; [contract](docs/PANEL_AUTH_MVP.md). Real mode selection and credentials remain owner-controlled. No Agent account mutation or credential/session handling. Live Agent Console: real source log as `tail -f` on MacBook, original timestamps/order, no omissions or semantic substitutes; fix emitter if insufficient, no new token files.

**Standing owner consent (14 December):** autonomous necessary scoped MVP fixes, code, mapped tests, docs, guarded deployments and narrowly justified exact UX-LOCK exceptions. Record each minimal exception and evidence; preserve baseline, unrelated accepted UX and negative checks. No routine approval. Stop only for unavailable authority, irreversible out-of-scope operation or unreconciled guard/unknown task. No destructive reset, public exposure, unrelated redesign, credential disclosure or agent account mutation. Physical install deferred. Earlier owner decisions: [immutable policy](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/AGENTS.md).

## Entry

Read [START_HERE](docs/START_HERE.md), [current handoff](docs/HANDOFF_NEXT_CHAT.md), [MVP scope](docs/MVP_EXECUTION_PLAN.md) and nearest scoped AGENTS.md. Resolve fresh main, independently attest A8 LIVE; historical evidence is not current state.

## Execution

- Only current paired A8 Termux Local Agent runs project builds, tests, deployment and device operations. Mac Agent: existing isolated read-only Test Lab screenshots/geometry/allowlisted GETs, exact LIVE/scope. FR-04-only authorized readiness and SSH relay exception ([runbook](docs/FRESH_INSTALL_ACCEPTANCE.md)); no Mac project QA/build. Use private execution repo, exact pairing and immutable receipts in handoff. No old executor/updater, S22, Codex, Work, sandbox, Actions or schedulers.
- One coherent main change, guarded exact standalone A8 source → deploy → verify; clean checkout, owned PID/ticks, rollback eligibility, protected services and HTTP readback. Queue ≠ deploy PASS; readback ≠ functional QA. HOLD on unknown/failed guard; no blind replay.
- Standing QA consent (22 November, until revoked): necessary nondestructive lint, formatting, types, tests, builds and guarded deployments, including owner absence; no routine approval. Use registered A8 QA `verify-changed.mjs --base=<verified-ancestor> --execute --approved-head=<exact-40-char-SHA> --approved-checks=<selected-categories>` and `--approved-test-files`; record exact receipts. `fast-flow.mjs` never runs tests. After terminal failure one narrow A8 diagnostic reproduction (exact SHA, named test, read-only fixture, no deploy), not QA PASS.
- No real customer-data mutations, destructive/physical tests, reboot, foreign services, WAN/DNS/Cloudflare operations, off-device transfers or independent Agent upgrades without distinct applicable scope. Docs-only: Git commit, no automatic tests, formatting, build or restart; explicit quality checkpoint may run requested static checks. Lab tooling-only changes require separate Lab qualification, no unrelated restart.

## FAST FLOW — owner direction (2026-12-05)

Smallest exact-SHA mapped QA; defer unrelated regression, coverage/builds to explicit release checkpoint. No duplicate test-all at commit/push/deploy or automatic Git/CI hooks. Preserve foundation, operational and ownership gates. See [guarded iteration](docs/DEV_ITERATION.md#fast-flow--targeted-qa-by-default-5-december).

80/20: working end-to-end MVP first; group coherent changes, defer low-value polish and nonblocking debt. One feature-local contract across runtimes (especially Public access), including status, loading, actions, errors and refresh. Preserve native components/theme, geometry, UX-LOCK and rollback.

Publication is not a deployment gate (5 December). No unpublish, zero sessions or successful publication inventory required before/after guarded restart. Preserve normal owner/source/UX-LOCK/rollback/protected/HTTP guards and independent detached Quick Tunnel worker, protocol, connector identities and URLs. Never terminate/recreate worker or separately unpublish/republish; preserve site lifecycle.

## QA workspace and storage policy

Reuse registered QA checkout, incremental builds and dependencies. No per-test clones or archives of full checkout, .git, dependencies or reproducible builds even after failure. Retain exact SHA, selected files, outcomes, diagnostics and unique unpublished work. Remove only disposable outputs after descendants exit and durable evidence. Preserve hosted data, real backups, rollback, protected services and owner work. Product archive/export is not QA archival. No cache/archive manager or scheduled cleanup.

## UX-LOCK — mandatory owner direction (2026-12-04)

Immutable baseline `0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7`; no baseline movement. Narrow exact MVP exceptions under standing 14 Dec consent; unrelated changes frozen. 5 Dec exception: new `apps/admin/src/components/action-confirmation.tsx` and migration of `apps/admin/src/components/public-access-panel.tsx` for system confirmation dialogs only; same risky-source scan, exact typed actions and identity. 10 Dec Python API/navigation, 13 Dec GitHub route/menu and central Security with common Node/Python access policy; 14 Dec central login. See [previous full policy](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/AGENTS.md) and [runbook](docs/FRESH_INSTALL_ACCEPTANCE.md) for precise historical exceptions; executable lock is authoritative.

- Backend-first feature-local UI under `apps/admin/src/app/`, reuse native components/styles. Existing Dialog/Button/Input, shared UI/layouts, global CSS, navigation, refresh/loading, theme, assets and dependency manifests/lockfile frozen except exact admitted changes. No custom CSS, inline styles, arbitrary Tailwind values/variants, important overrides, external UI, raw HTML, style injection or copied upstream frontend.
- Mandatory `scripts/quality/check-ux-lock.mjs` in changed-source planning, fast-flow, refresh and UI sync. No bypass via old live scripts, direct Git switch or HMR; no guard/baseline/call-site/test edits to force PASS. HOLD on failure. No runtime restart for lock-only tooling.
- **Navigation hierarchy (owner, 15 December 2026):** only one workspace-level horizontal submenu at the top of a page. Never stack two sibling top-level tab/navigation bars. Prefer a flat workspace menu for peer sections; do not introduce a parent tab solely to group two otherwise independent pages. When a genuine secondary level is necessary, it must be visibly nested inside its selected parent section/card, using existing shared navigation primitives; preserve canonical routes, active states and one refresh control. This applies to every new or revised screen. Do not duplicate the parent menu inside the child.
- Runit is a diagnostic inventory in MVP: one compact table, canonical owner-module links, existing standalone workers only; no general Add Service or duplicate hosting workflow on the Runit screen. Keep backend, actual identity warnings and existing worker operations intact unless separately scoped.
- One feature, one canonical location; no filler, duplicate navigation/descriptions/badges/refresh controls or extra confirmation/authorization gates. Stable geometry, last verified same-scope data on refresh, honest errors. Mapped A8 tests, presentation/code-budget checks and [visual regression](docs/DEV_ITERATION.md#ux-lock-after-accepted-closeout). No redesign/unrelated cleanup.

## Safety

Discovered services/processes/files/apps are external until verified owned. Never stop, adopt, edit or recover protected/foreign services. Local Agent, SSH and tunnels independent protected surfaces. Hosted Node shares Termux UID, not sandboxed: trusted owner-reviewed code only. Require central owner authority or applicable verified hosting token/policy. Preserve all execution/ownership/state checks; unknown/stale catalog, unsafe paths/symlinks, missing authorization or failed readback fail closed. Private HTTP only trusted LAN; no WAN/public proxy or unsolicited shell. No unauthorized deletion, package upgrades, SSH/WAN changes, backup transfer or reboot. Runit only supervisor, no competing watchdog/cron/scheduler; canonical lifecycle, boot, readiness, health/recovery, Agent and SSH workspaces.

## Product / acceptance

Basic = generic Termux management and independent Static/Node/Python Hosting, no named customer app/hardcoded project. Pro/Companion/Shizuku, public admin and untrusted isolation deferred. READY_FOR_ACCEPTANCE is not ACCEPTED. Historical G0–G2, UX, Hosting, Restic and lifecycle evidence apply only to recorded scopes. Android reboot G3, device-loss/off-device restore and complete public-hosting certification not established. FR-05 and migration separate.
