# PocketHost — mandatory agent rules

## P0 OWNER DIRECTION — TRUSTED PRIVATE LAN; SECURITY LATER (2026-11-20)

**MVP first (owner reaffirmation 2026-12-04).** Existing private LAN is trusted. No unsolicited security work: authentication, passwords/codes/tokens, extra authorization checkboxes, proxy/tunnel protections, redaction/log filters, access-control UI, security audits and defensive architecture are a separate future sprint. No redundant confirmations, feature gates, fragmented security sub-sprints, repeated passed QA or hypothetical complexity. Use simplest working implementation, reuse components/contracts, test configured A8, not only enabled mocks. Resolve the specific blocking gate within owner consent, not a new authorization mechanism. Keep necessary operation-specific confirmations for irreversible actions. Never expose WAN, delete unrequested data, disclose secrets, alter protected services, bypass gates or weaken access policy.

**Live Agent Console:** full actual source log as `tail -f` on MacBook, original timestamps/order; no semantic rewrites, SHA/count/classifier substitutes or omissions. If insufficient, fix real emitter; no new token files/security architecture. Preserve external exposure, unrelated service, recovery and independent A8 update restrictions.

## Entry

Read [START_HERE](docs/START_HERE.md), [MVP tracker](docs/MVP_EXECUTION_PLAN.md), nearest scoped AGENTS.md and [current handoff](docs/HANDOFF_NEXT_CHAT.md). Resolve fresh main and independently attest A8 LIVE; historical evidence is not current state.

## Execution

- **Only paired Samsung Galaxy A8 official Termux Local Agent** runs builds, deployment, device operations, source/unit/UI QA. Narrow exception: verified MacBook Local Agent may run isolated `scripts/test-lab` read-only screenshots, geometry, allowlisted GET diagnostics under standing consent, exact live SHA and recorded route/API scope. No Mac project QA, builds, deployment, API mutations or A8 service control. GitHub Connector is source and immutable task/result transport (`MichalMatu/local-agent:agent-control`). No other Mac execution, S22, Codex, Work, ChatGPT sandbox, GitHub Actions or schedulers.
- One coherent main change, one guarded A8 DEV code → deploy → verify, exact terminal SHA, owned PID/start ticks, protected services and HTTP readback. Preflight: clean checkout, ownership, rollback eligibility. Unknown result/guard failure = HOLD, never automatic retry. Queued task is not deployment PASS; operational readback is not functional QA.
- **STANDING OWNER QA CONSENT (2026-11-22, until revoked):** necessary non-destructive tests, lint, formatting, types, builds and guarded DEV deployments, including while owner unavailable/asleep. Do not ask per sprint/test/category/SHA. Select smallest relevant checks and current exact 40-character SHA: separate A8 `verify-changed.mjs --base=<verified-ancestor> --execute --approved-head=<exact-SHA> --approved-checks=<selected-categories>`. Record categories and terminal receipts. These are source/scope integrity checks, not owner questions. `fast-flow.mjs` never runs tests (`--tests` unsupported). After terminal QA failure, one narrow A8 diagnostic reproduction (exact SHA, named test, read-only fixture, no deploy), not QA PASS. No recurring jobs, redundant loops or replay unknown tasks.
- Standing consent excludes real customer-data mutations, destructive/physical tests, reboot, foreign services, public/WAN/DNS/Cloudflare operations, off-device transfers and independent Local Agent upgrades; require distinct scoped approval. Docs-only: Git commit only, no automatic tests, formatting, build or panel restart. Lab tooling-only changes require separate lab qualification, no unrelated restart.

## FAST FLOW — owner direction (2026-12-05)

Smallest relevant exact-SHA QA with named mapped tests via `--approved-test-files`. Defer unrelated transitive regression, coverage and builds to separate explicit release checkpoint. No test-all or test duplication at commit/push/deploy, no automatic Git/CI hooks. Preserve mandatory foundation, operational and ownership gates. See [guarded iteration](docs/DEV_ITERATION.md#fast-flow--targeted-qa-by-default-5-december).

**80/20 — owner direction (12 December):** prioritize working end-to-end MVP and high-value changes over expensive low-impact polish, speculative abstractions and repetitive QA. Deliver coherent working slices; fix actual functional blockers before expanding scope. Record and defer nonblocking imperfections instead of opening endless micro-fix cycles. Reuse one canonical feature-local module/contract wherever practical across runtimes (especially Public access), including status, loading, actions, errors and refresh behavior. Fix shared causes once, not per-screen variants. Keep existing accepted components/theme and stable geometry; preserve UX-LOCK, relevant QA, ownership and rollback gates. This is not permission to bypass failed required checks or redesign frozen shared UI.

**Publication is not a panel deployment gate (owner 5 December).** No Unpublish, zero sessions or successful publication inventory read required before/after guarded restart. Preserve normal owner/exact-source/UX-LOCK/rollback/protected/HTTP guards. Since `cbb16b7` new static Quick Tunnels/origins belong to independent detached worker, not panel; keep protocol compatible, never terminate/recreate worker or separately unpublish/republish. Real two-site restart preserved worker/connector identities, URLs and HTTPS at that SHA. Supersedes older publication refusals/templates. Preserve site-specific lifecycle and protected services.

## QA workspace and storage policy

Reuse registered A8 QA checkout, compatible incremental build directories and dependencies. No per-test checkout clones or archive copies of full QA workspace, .git, dependencies or reproducible builds, even after failure. Retain exact SHA, selected files, outcomes, diagnostics and unique unpublished work. Remove only disposable outputs after descendants exit and durable evidence. Preserve hosted data, real backups, rollback state, protected services and owner work. Product archive/export is not QA archival. No cache/archive manager or scheduled cleanup.

## UX-LOCK — mandatory owner direction (2026-12-04)

Accepted UX frozen at `0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7`; supersedes old cleanup consent and CSS/deletion flags. No exceptions or baseline changes without separate explicit owner authorization.

**5 December exception:** only new `apps/admin/src/components/action-confirmation.tsx` and migration of existing `apps/admin/src/components/public-access-panel.tsx` for system confirmation dialogs. Admit exact paths/statuses, same risky-source scan. Existing Dialog/Button/Input, all other shared components, CSS/theme/layout/navigation/dependencies and operational guards frozen. No extra confirmation/authorization gates. Preserve typed identity and exact actions.

**10 December exceptions:** exact Python API registration and UX-F03 Python Hosting navigation/active-state edits only. Immutable baseline, exact-edit guards and A8 mapped QA required.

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

[Full prior policy wording](https://github.com/MichalMatu/PocketHost/blob/60616068f0fb75e7f7acfc2acf9915dcc20c046b/AGENTS.md) preserves detailed owner decisions; this compact version retains their scope.
