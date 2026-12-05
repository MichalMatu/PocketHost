# PocketHost — mandatory agent rules

## P0 OWNER DIRECTION — TRUSTED PRIVATE LAN; SECURITY LATER (2026-11-20)

The owner treats the existing private LAN and this DEV panel as a trusted
environment. **Do not initiate security work without an explicit request.**
Authentication, tokens, protective proxy/tunnel changes, new log filtering
or redaction, access-control UI and security audits belong to a **separate
future sprint**. Do not make them a prerequisite for finishing the requested
Local Agent UI or divert the current functional sprint into security.

**P0 owner reaffirmation — MVP first (2026-12-04):** Complete the requested
functional MVP on the existing trusted private LAN before any dedicated security
iteration. Do not introduce new passwords, codes, tokens, authorization
checkboxes, access-control flows, redundant confirmations, feature gates,
security audits or defensive architecture as unsolicited MVP scope. Do not
fragment one coherent feature into security-related sub-sprints, duplicate
already-passed QA, or add complexity for hypothetical future requirements.
Use the simplest working implementation, reuse existing components and contracts,
and test the actual configured A8 panel rather than only enabled mock fixtures.
When an existing gate blocks an expressly requested MVP feature, resolve that
specific blocker within the owner's authorization; do not design a new
authorization mechanism. Security hardening is a separate final iteration,
started only on explicit owner direction. This prioritization does not authorize
public exposure, unrequested data deletion, disclosure of secrets, modification
of protected services, bypassing deployment/UX-LOCK gates or silently weakening
existing access policy. Keep only necessary operation-specific confirmations
for irreversible user actions, not a second blanket authorization checkbox.

**Live Agent Console acceptance:** show the real source log as-is, just like
`tail -f` on MacBook: full original lines with original timestamps/order,
without semantic rewrites, SHA-only entries, character-count stand-ins,
classifier labels or silent omission. Implement the straightforward private-LAN
view requested by the owner. Acknowledge when the A8 source itself does not
yet log enough detail; fix the real emitter instead of inventing summaries.
Do not introduce new auth-token files or security architecture for this task.

Continue respecting the pre-existing restrictions on external/public network
exposure, unrelated services, recovery, and independent A8 updates; defer
optional hardening, do not silently enable WAN access.

## Entry

Read this file, [START_HERE](docs/START_HERE.md), the [MVP tracker](docs/MVP_EXECUTION_PLAN.md) and only the nearest scoped `AGENTS.md`. Current source/quality status lives in the [current handoff](docs/HANDOFF_NEXT_CHAT.md); module evidence lives in the [22 November source checkpoint](docs/checkpoints/2026-11-22-source-modules-documentation-checkpoint.md); [21 November A8 evidence](docs/checkpoints/2026-11-21-pocket-host-mvp-handoff.md) and [18 November evidence](docs/checkpoints/2026-11-18-a8-p1-hardening-checkpoint.md) and older checkpoints are historical, not the execution baseline. Always read fresh `main` and independently verified A8 live SHA.

## Execution

- **Only paired Samsung Galaxy A8 official Termux Local Agent** may run builds, deployments, device operations and source/unit/UI QA. Narrow owner-requested exception: the verified MacBook Local Agent may run the isolated `scripts/test-lab` for read-only browser screenshots, geometry and allowlisted GET API diagnostics under standing owner QA consent, with an exact source SHA and a recorded allowlisted read-only route/API scope. Mac may not deploy, build, run project QA suites, mutate API settings or control A8 services. GitHub Connector is source and immutable task/result transport (`MichalMatu/local-agent:agent-control`). Never Mac outside the narrow Test Lab exception, S22, Codex, Work, ChatGPT sandbox, GitHub Actions or schedulers.
- One coherent code change on `main` → one guarded A8 DEV `code → deploy → verify` task → terminal exact-SHA, owned PID/start ticks, unchanged protected services and basic HTTP readback. Preflight must verify clean checkout, source ownership and rollback eligibility. Unknown result or guard failure = **HOLD**, not a retry.
- **STANDING OWNER QA CONSENT — all future PocketHost sprints (2026-11-22, until explicitly revoked).** The owner expressly authorized necessary non-destructive QA, tests, lint, formatting, typechecks, builds and guarded DEV deployment, including autonomous work while unavailable/asleep. **Do not ask again for approval per sprint, test, category or SHA.** Choose the smallest relevant verification categories and derive the **exact current 40-character SHA** yourself; pass both to the separate A8 `verify-changed.mjs --base=<verified-ancestor> --execute --approved-head=<exact-SHA> --approved-checks=<selected-categories>` gate. These arguments remain mandatory source/scope integrity checks, **not** new questions to the owner. Record chosen categories and receipts. `fast-flow.mjs` never runs tests (`--tests` is unsupported); targeted A8 QA is a separate task. No scheduled/recurring jobs, redundant test loops or automatic retry of unknown tasks. After a terminal QA failure, one narrow A8-only diagnostic reproduction (exact SHA, selected test name, read-only fixture, no deployment) is allowed to recover actionable failure details; this is diagnostic evidence, **not** QA PASS. The standing consent does **not** authorize real customer-data changes, destructive/physical tests, reboots, foreign services, public/WAN/DNS/Cloudflare operations, off-device transfer or independent Local Agent upgrades: those still need distinct scoped approval.
- Required deployment readback (owner/live SHA/PID/HTTP/protected services) is operational verification, **not functional QA**. A queue commit is not deployment PASS. A **standalone Mac Test Lab tooling-only source change**, which does not modify the panel runtime, does not warrant an unrelated A8 panel restart; it remains unvalidated until separately approved lab QA. Docs-only changes: Git commit only, **no build, test, formatting or panel restart**.

## FAST FLOW — owner direction (2026-12-05)

Use the smallest relevant test-file scope for routine changes on A8, with
one explicit exact-SHA QA invocation and a receipt. Select named mapped
tests using the existing verifier's `--approved-test-files` option; defer
unrelated transitive regression, coverage and builds to a separate release
checkpoint. No test-all or test duplication at commit, push or deployment.
Do not create automatic Git/CI test hooks. Preserve mandatory reviewed
foundation gates and all operational/ownership guards. See
[guarded iteration](docs/DEV_ITERATION.md#fast-flow--targeted-qa-by-default-5-december).

**Owner direction — 5 December: public publication is not a panel deployment gate.**
Do not require Unpublish, zero sessions, or a successful publication inventory
read before or after a guarded DEV panel restart. Proceed under normal owner,
exact-source, UX-LOCK, rollback, protected-service and HTTP guards. Since
`cbb16b7`, new static Quick Tunnels and their origins belong to one independent
detached publication worker, not to the panel. Keep its local control protocol
compatible across panel updates; do not terminate or recreate the worker during
deployment. Synthetic QA and real two-site panel restart acceptance passed
at `cbb16b7`; worker/connector identities, URLs and HTTPS were unchanged.
Do not issue separate unpublish or republish
commands as part of deployment. Independent protected services remain protected.
This supersedes prior active-publication refusal instructions and historical
deployment-task templates. Keep site-specific lifecycle semantics separate.

## QA workspace and storage policy

- Reuse the registered A8 development checkout, compatible incremental build directories and existing dependency stores. Never create per-test checkout clones or archive full QA workspaces, including after failed tests; no copies of `.git`, dependency trees or reproducible builds as routine evidence.
- Keep the exact source SHA, selected test files, outcome, necessary diagnostics and unique unpublished work. Remove only disposable test outputs after descendants exit and durable evidence exists.
- Preserve hosted site/Node data, actual user backups, required deployment rollback state, protected services and active owner work. Product archive/export features are not QA archives.
- No additional cache manager, archive manager or scheduled cleanup service. Docs-only policy edits require no A8 build, test or restart.

## UX-LOCK — mandatory owner direction (2026-12-04)

Accepted UX is frozen at `0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7`. This supersedes standing UX cleanup consent and old CSS/deletion review flags. No exceptions or baseline changes without separate explicit owner authorization.

**5 December owner-approved exception:** only the new
`apps/admin/src/components/action-confirmation.tsx` and migration of the
existing `apps/admin/src/components/public-access-panel.tsx` may change
under shared components for system confirmation dialogs. Admit these exact
paths/statuses in UX-LOCK; apply the same risky-source scan as features.
The baseline, existing Dialog/Button/Input primitives, all other shared
components, CSS, theme, layout, navigation, dependencies and operational
guards remain frozen. No additional confirmation or authorization gates.
Preserve existing typed identity requirements and exact action semantics.

**5 December owner-approved S8C latency exception:** permit only `M` for
`apps/admin/src/components/traffic-panel.tsx` and
`apps/admin/src/lib/traffic-analytics.ts` relative to the unchanged UX baseline.
Reuse the current Traffic Analytics card, range and refresh flow; display mean,
maximum and measured response coverage, including missing/partial samples.
Apply the existing risky-source scan and targeted UX-LOCK/UI tests. No new CSS,
components, polling, endpoint, dependency, navigation or backend changes. All
other frozen paths and guards remain unchanged.

- Backend-first; feature-local UI only under `apps/admin/src/app/`. Reuse native components and existing styles. Never change global CSS, shared UI/layouts, navigation, refresh/loading, theme, assets or dependency manifests/lockfiles. No new custom CSS, inline styles, arbitrary Tailwind values/variants, important overrides, external UI, raw HTML or style injection. Do not copy upstream frontends.
- Mandatory immutable-baseline `scripts/quality/check-ux-lock.mjs` gate in changed-source planning, fast-flow, refresh and UI sync. No bypass via old live scripts, direct Git switch or HMR. Do not edit the guard, baseline, call sites or tests to force a PASS. HOLD on any failure. No runtime restart for lock-only tooling.
- One feature, one canonical location; no filler, duplicate navigation, descriptions, badges or extra refresh controls. Keep card geometry stable, previous verified data on refresh and honest error states. Run mapped A8 tests and existing presentation/code-budget checks; use [visual regression rules](docs/DEV_ITERATION.md#ux-lock-after-accepted-closeout). No redesign or unrelated cleanup.

## Safety

- Discovered processes, services, applications and user files are **external until verified owned**; never stop, adopt, edit or recover protected/foreign services. Local Agent and SSH/tunnels are independent protected surfaces.
- Hosted Node code shares the Termux UID and is **not sandboxed**; trusted owner-reviewed code only. Node writes require the verified owner token in protected mode. The owner expressly authorized optional token access on the trusted private LAN; only explicit host-selected trusted-lan mode may waive that credential. All existing execution, ownership and state checks remain mandatory. Unknown/stale catalog, unsafe path/symlink, missing authorization or failed readback must fail closed.
- DEV panel is unauthenticated HTTP restricted to **trusted private LAN**, never WAN or a public proxy by default. No exposed credentials, unsolicited shell, SSH/WAN changes, package upgrades, reboot, physical destructive tests, backups or off-device transfer without distinct scope-specific approval.
- Runit is the only process supervisor; do not add a competing watchdog, cron or scheduler. Preserve access to Runit lifecycle and autostart, Android boot, Hosting readiness, manual health/recovery, Local Agent and SSH in their canonical workspaces; do not require duplicated pages.

## Product / acceptance

- Basic: generic Termux host/platform management, independent Static and Node Hosting; no named hosted customer app or hardcoded project.
- Pro/Companion/Shizuku, public hosting and untrusted-source isolation are deferred. Delivery stage `READY_FOR_ACCEPTANCE` is not `ACCEPTED`.
- Static + trusted Node device flows and scoped P1 QA are proven **only within recorded scopes**. The source-level G0–G2 gate passed at d2bacd0; the owner accepted the current browser UX, and scoped on-device Restic staging restore and fixed S1–S4 service lifecycle have physical PASS evidence. Android reboot G3, loss-of-device/off-device restore and public-hosting certification are not established.
