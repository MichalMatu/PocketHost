# PocketHost — mandatory agent rules

## P0 OWNER DIRECTION — TRUSTED PRIVATE LAN; SECURITY LATER (2026-11-20)

**MVP first (owner reaffirmation 2026-12-04).** Trusted private LAN. Authentication, passwords/codes/tokens, extra authorization checkboxes, proxy/tunnel protections, redaction/log filters, access-control UI, security audits and defensive architecture require separate owner scope. No redundant confirmations/gates, fragmented security work, repeated passed QA or hypothetical complexity. Reuse contracts and simplest working implementation; test configured A8, not just mocks. Resolve the specific gate within consent; retain irreversible-action confirmations. Never expose WAN, delete unrequested data, disclose secrets, alter protected services, bypass gates or weaken access policy.

**Live Agent Console:** full actual source log as `tail -f` on MacBook, original timestamps/order; no semantic rewrites, SHA/count/classifier substitutes or omissions. If insufficient, fix real emitter; no new token files/security architecture. Preserve external exposure, unrelated service, recovery and independent A8 update restrictions.

**14 December — FR-04D2 separate owner scope:** implement single-owner panel login/password and complete central Security UX using existing CMS components, with E2E qualification. See [PANEL-AUTH-MVP](docs/PANEL_AUTH_MVP.md). This is the explicit scoped follow-on to the earlier hosting-only Security change; it is not authorization for public/WAN access, broad UX-LOCK exceptions, real credential mutation by an Agent or unrelated security architecture. Immutable UX-LOCK and its separate exact-exception rule remain in force.

**14 December — standing owner implementation consent (supersedes routine separate UX-LOCK approval prompts for required MVP work):** Owner: "masz zgode na wszystkie wymagane zmiany nie pytaj wiecej nie blokuj rozwoju". Proceed autonomously with necessary scoped MVP fixes, including narrowly justified exact UX-LOCK exceptions, code, tests, docs and guarded deployment. Record each minimal exception and evidence; preserve the immutable baseline, unrelated accepted UX and negative checks. Do not ask again for routine implementation decisions. This is not a request for destructive reset, public exposure, unrelated redesign, disclosure of secrets or real account credentials; preserve the explicitly deferred physical install and owner-local account actions. Stop only for genuine unavailable authority, irreversible operations outside scope, or a failed/unknown guard that cannot be safely reconciled.

## Entry

Read [START_HERE](docs/START_HERE.md), [MVP tracker](docs/MVP_EXECUTION_PLAN.md), nearest scoped AGENTS.md and [current handoff](docs/HANDOFF_NEXT_CHAT.md). Resolve fresh main and independently attest A8 LIVE; historical evidence is not current state.

## Execution

- **Only current paired A8 Termux Local Agent** runs builds, deployment, device operations, source/unit/UI QA. Mac Agent: isolated `scripts/test-lab` read-only screenshots, geometry and allowlisted GETs, exact LIVE/scope. **FR-04 only:** owner-approved [readiness and SSH relay exception](docs/FRESH_INSTALL_ACCEPTANCE.md), no Mac-host project builds/tests. GitHub Connector uses immutable `MichalMatu/local-agent:agent-control` tasks/results. No S22, Codex, Work, sandbox, Actions or schedulers.
- One coherent main change, guarded A8 DEV code → deploy → verify: exact terminal SHA, owned PID/ticks, protected services, HTTP readback. Preflight clean checkout, ownership and rollback eligibility. Unknown/guard failure = HOLD, no auto retry. Queue ≠ deploy PASS; readback ≠ functional QA.
- **STANDING OWNER QA CONSENT (2026-11-22, until revoked):** necessary non-destructive tests, lint, formatting, types, builds and guarded DEV deploys, including while owner unavailable/asleep. No per-sprint/test/category/SHA approval. Smallest relevant checks via separate A8 `verify-changed.mjs --base=<verified-ancestor> --execute --approved-head=<exact-40-char-SHA> --approved-checks=<selected-categories>`; retain categories/terminal receipts. Scope/source integrity checks are not owner questions. `fast-flow.mjs` never runs tests (`--tests` unsupported). After terminal failure, one narrow A8 diagnostic reproduction (exact SHA, named test, read-only fixture, no deploy), not QA PASS. No recurring jobs, redundant loops or unknown task replay.
- Standing consent excludes real customer-data mutations, destructive/physical tests, reboot, foreign services, public/WAN/DNS/Cloudflare operations, off-device transfers and independent Local Agent upgrades; require distinct scoped approval. Docs-only: Git commit only, no automatic tests, formatting, build or panel restart. Lab tooling-only changes require separate lab qualification, no unrelated restart.

## FAST FLOW — owner direction (2026-12-05)

Smallest exact-SHA mapped QA via `--approved-test-files`; defer unrelated regression, coverage/builds to explicit release checkpoint. No duplicate/test-all at commit/push/deploy or auto Git/CI hooks. Preserve foundation, operational and ownership gates. See [guarded iteration](docs/DEV_ITERATION.md#fast-flow--targeted-qa-by-default-5-december).

**80/20 — owner direction (12 December):** prioritize working end-to-end MVP and functional blockers; defer low-value polish, speculative abstractions and repetitive QA. Deliver coherent slices; record nonblocking debt. Reuse one feature-local module/contract across runtimes (especially Public access), including status, loading, actions, errors and refresh. Fix shared causes once. Preserve accepted components/theme, stable geometry, UX-LOCK, QA, ownership and rollback; never bypass failed gates or redesign frozen UI.

**Publication is not a panel deployment gate (owner 5 December).** No Unpublish, zero sessions or successful publication inventory read required before/after guarded restart. Preserve normal owner/exact-source/UX-LOCK/rollback/protected/HTTP guards. Since `cbb16b7` new static Quick Tunnels/origins belong to independent detached worker, not panel; keep protocol compatible, never terminate/recreate worker or separately unpublish/republish. Real two-site restart preserved worker/connector identities, URLs and HTTPS at that SHA. Supersedes older publication refusals/templates. Preserve site-specific lifecycle and protected services.

## QA workspace and storage policy

Reuse registered A8 QA checkout, incremental builds and dependencies. No per-test clones or archives of full QA checkout, .git, dependencies or reproducible builds, even after failure. Retain exact SHA, selected files, outcomes, diagnostics and unique unpublished work. Remove only disposable outputs after descendants exit and durable evidence. Preserve hosted data, real backups, rollback, protected services and owner work. Product archive/export is not QA archival. No cache/archive manager or scheduled cleanup.

## UX-LOCK — mandatory owner direction (2026-12-04)

Accepted UX frozen at `0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7`; supersedes old cleanup consent and CSS/deletion flags. No baseline changes; required MVP-only exact exceptions are authorized by the standing 14 December implementation consent above. Unrelated changes remain frozen.

**5 December exception:** only new `apps/admin/src/components/action-confirmation.tsx` and migration of existing `apps/admin/src/components/public-access-panel.tsx` for system confirmation dialogs. Admit exact paths/statuses, same risky-source scan. Existing Dialog/Button/Input, all other shared components, CSS/theme/layout/navigation/dependencies and operational guards frozen. No extra confirmation/authorization gates. Preserve typed identity and exact actions.

**Exceptions:** 10 Dec Python API/navigation; 13 Dec GitHub route/menu only ([FR-04D0](docs/FRESH_INSTALL_ACCEPTANCE.md)); 13 Dec owner requests one Security module and one dedicated Security route/menu item, removal of duplicated project-local token forms/actions, and common Node/Python access policy. Exact edits, immutable baseline, mapped A8 QA. Existing host mode remains unchanged until explicit selection; Security is not a new whole-panel authentication system. Do not scatter security controls in hosting pages.

- Backend-first, feature-local UI only under `apps/admin/src/app/`. Reuse native components/styles. No global CSS, shared UI/layouts, navigation, refresh/loading, theme, assets, dependency manifests/lockfile changes, custom CSS, inline styles, arbitrary Tailwind values/variants, important overrides, external UI, raw HTML, style injection or copied upstream frontend.
- Mandatory immutable baseline `scripts/quality/check-ux-lock.mjs` in changed-source planning, fast-flow, refresh and UI sync; no bypass via old live scripts, direct Git switch or HMR. No guard/baseline/call-site/test edits to force PASS. HOLD on failure. No runtime restart for lock-only tooling.
- One feature, one canonical location; no filler, duplicate navigation/descriptions/badges/refresh controls. Stable geometry, previous verified data on refresh, honest errors. Mapped A8 tests, presentation/code-budget checks and [visual regression](docs/DEV_ITERATION.md#ux-lock-after-accepted-closeout). No redesign/unrelated cleanup.

## Safety

- Discovered processes/services/apps/files are external until verified owned. Never stop/adopt/edit/recover protected or foreign services. Local Agent and SSH/tunnels independent protected surfaces.
- Hosted Node shares Termux UID, **not sandboxed**: trusted owner-reviewed code only. Writes require verified owner token in protected mode; only explicit host-selected trusted-lan mode waives it. Preserve all execution/ownership/state checks. Unknown/stale catalog, unsafe paths/symlinks, missing authorization or failed readback fail closed.
- Unauthenticated DEV HTTP only trusted private LAN, never WAN/public proxy by default. No exposed credentials, unsolicited shell, SSH/WAN changes, package upgrades, reboot, physical destructive tests, backups or off-device transfer without distinct scoped approval.
- Runit only supervisor, no competing watchdog/cron/scheduler. Keep Runit lifecycle/autostart, Android boot, Hosting readiness, manual health/recovery, Agent and SSH in canonical workspaces, not duplicate pages.

## Product / acceptance

Basic = generic Termux management and independent Static/Node Hosting, no named customer app/hardcoded project. Pro/Companion/Shizuku, public hosting and untrusted isolation deferred. READY_FOR_ACCEPTANCE is not ACCEPTED. Historical G0–G2 at d2bacd0, accepted browser UX, scoped Static/trusted Node, P1, Restic staging and S1–S4 device lifecycle apply only to recorded scopes. Android reboot G3, device-loss/off-device restore and public-hosting certification not established.

[Complete previous policy](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/AGENTS.md) retains detailed owner decisions.
