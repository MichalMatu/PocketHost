---
status: active
owner: product
last_reviewed: 2026-11-25
purpose: Deferred feature sprint dependencies and acceptance requirements
---

# Deferred post-UX feature backlog

## Sprint 8 — HTTP performance and traffic latency (BACKEND DEPLOYED_SCOPED — UI HOLD)

Owner direction (2026-12-05): preserve both existing external Cloudflare tunnels (Raspberry Pi Zero and Samsung S20) and all domain/DNS settings. The owner identifies wreckscanner.pl and dlugostoi.pl as available for future reuse; this is not a DNS inventory or cutover authorization. PocketHost remains a general-purpose hosting panel; an optional future purchased-subdomain provider is a separate side idea, not a platform redesign. Defer real Cloudflare operations and CF2/CF4/CF5 until the owner returns to configure them. Proceed autonomously with bounded local work through Chat Bridge: S8, S9, S10, then fixture-only S11 and review of existing persistent-data backup contracts. Preserve all independent external services, no package installation, real webhook/notification delivery, real-data mutation, reboot or off-device transfer. One coherent batch at a time; FAST FLOW and UX-LOCK remain mandatory.

Extends S3 and S5 without changing process ownership.

- [x] S8A: establish exact-SHA A8 baseline with representative compressible/incompressible assets, GET/HEAD, concurrent traffic, CPU, RSS, response bytes and latency. Evaluate gzip only where net benefit is measured; retain per-site process model.
- [ ] S8B (deferred; end-to-end benefit not established): implement bounded static compression if justified, respecting Accept-Encoding quality, Content-Encoding/Vary, HEAD parity, release identity, existing cache policy and unchanged fallback bytes. Do not compress arbitrary Node traffic or duplicate upstream process code.
- [x] S8C backend: extend completed-response traffic aggregates with bounded latency statistics (explicit units, counts, missing state, schema migration/retention). Preserve 24h/7d, existing byte semantics and old snapshots; distinguish application response time from synthetic health probes. No per-request SQL or unbounded histories.
- [ ] S8D (scoped fixture QA and guarded deploy PASS; real-project subsequent-start readback pending): prove correctness, measured A8 resource budgets and regression behavior. If gzip or a latency metric fails the measured gate, document rejection rather than force adoption. Exact-SHA QA and guarded deploy/readback; confirm existing-project traffic collection on normal subsequent starts, without restarting unrelated workloads.

S8A evidence (2026-12-05): [A8 baseline receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-s8a-static-http-baseline-bf4194f-20261205-v2.json) PASS at exact live `bf4194f0b8d8319cd23f79e7c925dce82fdef464`. First task stopped before measurement because README.md was omitted from the docs-only allowlist; corrected task passed. 128 measured and four warmup GET/HEAD requests, 32/256 KiB repetitive JS and random binary, concurrency 1/4, isolated loopback with telemetry enabled. GET median 4.91–6.64 ms (single), 14.79–20.51 ms (four concurrent), peak RSS 79128 KiB. Offline gzip level 6: 256 KiB repetitive input → 998 bytes (99.62% smaller, 3 ms mean CPU); random input expanded slightly at ~19 ms CPU. Synthetic data and small samples do not establish end-to-end benefit. Both LAN site gateway and public static origin currently forward only Host to the site, not Accept-Encoding; public origin also filters response headers. S8B deferred rather than change gateway/public path or add overhead without representative end-to-end benefit. No live or public changes; no new cache or compression manager. S8C backend latency aggregates next; shared TrafficPanel is UX-LOCK frozen, so do not edit it without a separate approved exception or a compliant feature-local presentation.

**S8C backend / S8D scoped qualification — DEPLOYED_SCOPED (5 December).** Exact QA and live source `e18ba50edd8d58b34176464254c84764487afd27`. [Focused QA](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-s8c-latency-qa-e18ba50-20261205-v1.json) PASS, seven categories including four traffic test files, UX-LOCK 84 paths and code budgets. Four isolated 300-request samples compare the whole collector against no collector: mean CPU overhead 154000 us per 300 requests, mean RSS overhead 2002944 bytes, peak RSS difference 1596 KiB, enabled snapshots 556–557 bytes. This is not a measurement of the incremental latency-only overhead or production capacity. [Guarded deployment](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-s8c-latency-deploy-e18ba50-20261205-v1.json) PASS, exact live SHA, panel HTTP reachable, protected services unchanged, no repeated tests. Existing schema-1 snapshots retain counts; missing duration samples are not zero, duration is monotonic server observation-to-finish time (not client/network latency), bounded to one hour, with measured sample count, mean and max per hour and selected range. Existing Node readiness exclusion and static health/preview inclusion remain unchanged. No new daemon or polling. Actual existing applications adopt collector changes only on subsequent normal starts; this has not been independently observed on real projects. Nine mapped transitive Node regression files, admin lint and full release QA deferred. No Cloudflare, public traffic, or actual project-data operations.

**S8C UI — HOLD for a narrow UX-LOCK exception.** The current canonical TrafficPanel already owns the single read/refresh flow and rendering, and its parser is also frozen. Do not copy the panel into a feature-local file, add a second fetch, or create a second card just to evade the lock. Suggested separately approved exception: only `apps/admin/src/components/traffic-panel.tsx` and `apps/admin/src/lib/traffic-analytics.ts` (modified relative to unchanged UX baseline), with existing card/range/refresh flow, truthful missing-state and partial sample coverage, no CSS or navigation changes, scoped QA and matching Mac Test Lab before/after. The backend is deployed but the latency metrics are not yet shown in the UI. This does not block the next independent owner-authorized local S9A source inventory. Do not initiate the next batch in this closeout; use next Chat Bridge turn.

## Sprint 9 — File Manager Pro and project dependencies (DEFERRED AFTER UX-07 — TODO)

Keep file and package changes as separate verified batches; use staged releases, not in-place edits of active deployments.

- [ ] S9A: compare upstream ZIP create/extract, multi-selection and file actions with the existing TermuxFileExplorer and Static bundle import/export. Fill only verified gaps; scope project actions to owned staging, enforce archive entry/size/count limits and preserve rollback.
- [ ] S9B: add useful selection, archive preview and explicit batch outcomes with path/identity checks, cancellation and stale-selection handling. Test malformed archives, partial failures, foreign paths and protected services; no real-data batch operations without separate approval.
- [ ] S9C: compare upstream package inventory/install/remove/update with existing Node dependency review and NodeDependencyPreparer. Add missing read-only per-project inventory and candidate manifest/lock changes through current staged dependency/build flow; no npm update or pip install in a live runtime, no host-global changes. Python packages stay in S12.
- [ ] S9D: separate exact-SHA QA and guarded deploy/readback for file and dependency batches. Preserve known immutable release and dependency attestation contracts.

## Sprint 10 — Monitoring and optional notifications (DEFERRED AFTER UX-07 — TODO)

Depends on S8 telemetry and existing runit readiness contracts.

- [ ] S10A: reuse existing on-demand owned health probes and add bounded history/latency presentation for observations that actually occur. Distinguish stopped, unknown and unhealthy; show observed coverage and never infer continuous uptime from sparse samples.
- [ ] S10B: evaluate upstream Telegram/Discord event notifications; design deduplicated, rate-limited alerts for existing verified events, explicit delivery status and no secrets in UI/task output. External delivery and real credentials require distinct owner approval; fixtures only until then.
- [ ] S10C: no new polling daemon, cron or auto-healer. Any continuous monitoring cadence or external alerts require separate owner scope. Keep runit the sole supervisor; do not restart apps because a dashboard observation fails.
- [ ] S10D: exact-SHA A8 QA and guarded deploy/readback for approved local functionality; use fake notification transport for tests. Record separately whether external delivery is approved/qualified.

## Sprint 11 — GitHub Auto Deploy (DEFERRED AFTER UX-07 — TODO — GATED)

Depends on S7/S9 candidate creation and S10 visibility; reuse existing GitHub preview, immutable source/release, dependency/build, owner and rollback contracts.

- [ ] S11A: design and test an opt-in per-project deployment intent pinned to repository/branch/commit; replay/idempotency, concurrency and stale candidate checks. Use isolated signed-event fixtures, never an automatic git pull/npm install/restart in the active tree.
- [ ] S11B: map valid events to the existing staged review and guarded deployment; keep failures visible, retain prior release, verify exact source and protected services. Automatic application of reviewed policy requires distinct owner consent.
- [ ] S11C: external webhook ingress, credentials, signature verification, public exposure and trust policy require an explicitly approved separate scope; do not expose the LAN admin or route tasks through a competing agent/scheduler. Until approved, qualify local fixtures only and retain manual deployment.
- [ ] S11D: exact-SHA A8 QA and guarded deploy/readback of any approved local changes. External end-to-end acceptance remains gated; no claim of live auto-deploy from fixture results.

## Sprint 12 — Python/PHP Hosting (DEFERRED AFTER UX-07 — TODO — GATED)

Depends on closed or explicitly deferred S11 and accepted shared staging, ownership, dependency and readiness contracts. Separate owner authorization for additional runtimes/host package changes.

- [ ] S12A: compare upstream Python/PHP launchers/templates with the existing Static/Node host and runit contract. Design runtime-specific adapters with resource limits, private assigned ports, immutable releases and rollback; no untrusted code isolation claim.
- [ ] S12B: qualify one runtime at a time in isolated A8 fixtures, including dependency versions (private Python environment), start/stop/health/logs, crash containment, upgrades and rollback. No global pip installs or blanket package changes.
- [ ] S12C: exact-SHA QA and guarded deployment per runtime after approval. Reject or defer unsupported/resource-heavy capabilities rather than weaken the current runtime.
