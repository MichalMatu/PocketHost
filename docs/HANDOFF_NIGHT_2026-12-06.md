---
status: closed
owner: core
last_reviewed: 2026-12-07
purpose: Bounded unattended technical continuation after NUX-06
---

# PocketHost — night handoff, 6/7 December 2026

**CLOSED_SCOPED / READY_FOR_OWNER_ACCEPTANCE (7 December).** See the [final checkpoint in the canonical handoff](HANDOFF_NEXT_CHAT.md#final-checkpoint--n1n5-closed_scoped--ready_for_owner_acceptance-7-december) for exact QA/live SHAs, receipts and remaining acceptance limits. The original execution instructions below are historical; do not resume N1–N5 or start another sprint.

## Owner direction and scope

Owner requested clean closure of the current stage, then a new ChatGPT
conversation for unattended overnight code work without repeated consent
questions. Owner explicitly complained about repeated unwanted UX changes.
This handoff implements a stricter overnight production-frontend freeze.
It does not grant capabilities beyond the existing connectors, Local Agent
installation, or root AGENTS.md. Existing standing QA/deployment consent
already covers the owner's absence/asleep. Do not edit AGENTS.md, UX-LOCK
or approval guards to obtain more permission.

## Exact checkpoint and first gate

- Runtime and QA last independently verified:
  `eaaab4c1654cfad82ffccdeac46ac80254fd2dd3`.
- NUX-06 [focused QA PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-nux06-build-entry-qa-eaaab4c-20261206-v1.json):
  format, admin types, budgets, workspace UI; UX-LOCK 141; 130183 ms.
- [Guarded deployment PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-nux06-build-entry-deploy-eaaab4c-20261206-v1.json):
  live/marker/checkout exact; protected services unchanged, 41521 ms.
- **NUX-06 CLOSED_SCOPED (engineering).** [Mac terminal receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-nux06-build-entry-after-eaaab4c-20261206-v1.json):
  done/exit 0, OBSERVED, exact runtime/tool SHA, 9/9 rendered,
  zero JS/request errors, overflow, overlap or unlabeled controls.
  All common summary heights unchanged (233/149/149 px).
  Build cards are each 32 px taller in settled observation, with
  added status content; not a measured transition shift. No delayed
  build-read replay, editor/review contents or manual visual acceptance
  certified. Local folder `1796595055449-eaaab4c1`. Single first
  navigation 7219 ms; Source 87 ms, Build 325 ms tab readiness only.
  No writes; project API HTTP 200 with valid shape. Owner visual
  acceptance remains open. Do not redo this capture routinely.
- NUX-05 prior visual observation
  [9/9 clean](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-nux05-source-entry-after-2e07a1e-20261206-v1.json).
  Local folder `1796593998300-2e07a1e7`, common summary 233/149/149 px,
  no error/overflow/overlap; first navigation 9275 ms (one observation,
  not benchmark), Source 115 ms and Build 152 ms tab readiness only.
- NUX-01 async plan [A8 measurements](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-node-async-plan-timing-9b79862-20261206-v2.json):
  two concurrent catalog reads 64/58 ms while plan pending; sequential
  plan 1409 ms LAN, prior 1495 ms. No claim of browser benchmark.
- Panel `http://192.168.0.16:18878/projects`;
  BizPage `http://192.168.0.16:19300/` last HTTP 200 on A8 LAN interface.
  Owned G5 project `node-07edeaf490ed4e41bacad04bca3b45c2`,
  active release `r-6e556d718962459ea37cabe23e66bceb`.
  Leave this runtime and its data alone. Public option enabled, stopped
  at last readback; public reachability not tested or authorized.
- Docs-only commits can move main ahead of runtime; attest same
  non-doc tree and exact live marker. Never deploy solely for docs.
- This is scoped engineering closure, not owner visual acceptance.

## Hard overnight freeze: no production UX changes

**No changes under apps/admin/src/, apps/admin/public/, shared browser
components/styles/theme, index HTML, dependencies/lockfiles, navigation,
copy, visible UI behavior or layout.** Do not redesign, restyle, add
buttons, approvals, banners, cards, tabs, or even a seemingly harmless
spacing fix. No changes to UX-LOCK baseline/checker/callers or tests that
weaken accepted assertions. Existing UI tests may gain assertions but
not be weakened to make a failure pass. This is intentionally stricter
than the normal feature-local UX allowance in AGENTS.md.

Before every overnight code commit compare changed paths against this
freeze. Additionally inspect backend changes for existing API contract
and output changes affecting visible presentation. Add new read-only
projection/helper contracts separately; preserve existing fields,
semantics and defaults until an explicitly authorized daytime UI slice.
If a change needs frontend code, document exact component, evidence and
minimal proposed diff instead; move to an independent backend/test item.
Do not alter the lock guard to encode or bypass this temporary scope.

## Ordered unattended backlog (finite; stop at clean completion)

1. **N1 / NUX-04 backend catalog facts.** Inspect existing Node catalog,
   runtime identity and ownership checks. Design a minimal read-only,
   bounded verified runtime projection for catalog consumers, without
   changing existing catalog fields or wiring UI tonight. Use existing
   host/runtime facilities; no new cache, manager, npm probes, writes,
   public API exposure or unbounded N+1 health probes. Fixtures must
   distinguish running/stopped/unprovisioned/unknown and reject stale,
   foreign or conflicting ownership. Measure request work deterministically
   (call counts/fixture) rather than inventing speed. If no bounded safe
   approach, document the gap and continue with N2.
2. **N2 / LAN capacity qualification.** Review and extend isolated
   fixtures for eight independent Node applications, LAN port allocation,
   collision handling, readiness and exact routing/identity. Existing
   Node LAN port pool 19300–19331 is not proof of eight running apps.
   Verify isolation, failure of one origin not affecting others, release
   changes and existing static compatibility where relevant. Use only
   QA fixtures; no real BizPage restart/overwrite, no eight actual
   services or public tunnels. Check existing tests first; do not
   duplicate passed assertions. Leave source unchanged if evidence is
   already sufficient. Fix a reproduced backend defect only within scope.
3. **N3 / build and runtime consistency.** Add targeted fixture coverage
   for read-only dependency/build observations, candidate changes during
   reads, delayed replies and explicit mutation freshness. Inspect current
   NUX-06 interaction tests and existing host review tests. No production
   frontend edits. If a UI race is demonstrated, preserve failing evidence
   in a clearly identified diagnostic or checkpoint; do not silently
   weaken assertions or ship a broken suite.
4. **N4 / NUX-08 onboarding qualification.** Review the existing A8
   browser-oriented UI fixtures for pinned GitHub selection, npm draft,
   ZIP/folder imports and explicit stage. Extend only missing synthetic
   regression cases; no real account/source mutations, real upload into
   the live G5 project, external transfers or live browser writes. A
   fixture PASS is not a real browser click-through PASS. If full actual
   browser workflow needs separate authorization or live writes, leave
   the limitation explicit and move on.
5. **N5 / NUX-07 technical parity.** Inspect existing data/releases/logs/
   settings/publication contracts against accepted Static behavior;
   add missing targeted read-only/isolated fixture tests and fix bounded
   reproducible backend defects. No new UI settings, real backup/restore,
   public publish/unpublish, or behavior changes of live services.
   Catalog and UI wiring, visual acceptance, actual browser onboarding,
   separate-device BizPage reachability and real WAN publication remain
   separate daytime scope.

Choose small coherent changes, skip already proven cases, no busywork.
Do not start security sprint, optional infrastructure or unrelated project.
Stop once these scopes are complete or all remaining items need owner
review. Write exact receipts, unresolved bugs, deferred work and latest
live/QA/main SHA to the canonical handoff. Do not run full test-all,
coverage or redundant deploys to fill the night.

## Execution and permissions (existing standing consent)

Read root AGENTS.md, START_HERE, UX_EXECUTION_PLAN, DEV_ITERATION,
LOCAL_AGENT_TERMUX and relevant nearest scoped AGENTS before editing.
Use GitHub Connector for source and transport only; exact paired A8
for all source QA/build/DEV deployments, existing isolated Mac Test Lab
only for allowed read-only observations, never Mac for source QA.
No new scheduler, cron, daemon, GitHub Actions, Codex, Work or sandbox
execution. No extra approvals for ordinary scoped Git commits, selected
A8 QA categories, exact SHAs, diagnostics or guarded DEV deployment.
Owner has already authorized these under AGENTS.md.

Use private `MichalMatu/local-agent:agent-control` immutable tasks
and compare-and-swap updates. Re-read current main, control HEAD,
task receipt, outstanding tasks and live/QA status before each step.
A8 exact installation:
`android-termux-a8/fa8acc66-2f97-4600-845f-b35b0ada3a78`.
Mac:
`macbook-michal/cfea4cc3-b54c-4b6d-b9a6-758d12733e98`.
Use previous verified QA/deploy task as template, pin expected QA
checkout (may differ from LIVE after failed QA). QA worktree
`$HOME/Projects/PocketHost-A8-QA`, live
`$HOME/Projects/PocketHost-A8-DEV`.
For each coherent change run only relevant mapped tests with
`verify-changed.mjs --base=<ancestor> --execute --approved-head=<40hex>
--approved-checks=<categories> --approved-test-files=<mapped-files>`.
Do not repeat unrelated passed QA. Tests-only/docs-only work does not
warrant a runtime deployment. For qualified runtime backend changes,
one guarded `fast-flow.mjs --base=<actual-live> --target=<target> --apply`
and terminal exact readback. Never bypass guards. No independent Local
Agent upgrades, physical reboot, external/foreign service changes,
real data deletion/restores, WAN/DNS/Cloudflare actions, secret access
or off-device transfer. User approval only for these exceptions, not
routine work. If a task result is unknown, HOLD that resource and do
not replay; proceed only with independent read-only analysis. A
terminal failure may get one targeted diagnostic under existing
AGENTS rules, then a coherent fix and new exact-SHA QA; avoid loops.

## Unattended continuation mechanics

A new chat cannot initiate its own turns or guarantee an entire night
of execution solely because this file says so. Existing Local Agent
can execute a submitted immutable task; it does not autonomously
choose subsequent code changes. Existing owner-operated Chat Bridge
can provide the continuation message in the active new conversation
if enabled and functioning. No new scheduled job or persistent
agent is introduced here. The owner previously disabled Chat Bridge;
the operator must enable it if unattended continuation is desired.
Do not claim it is enabled or working until verified. On each
continuation, inspect real results, take the next safe action, and
publish concise status. No unnecessary consent request. When done,
state CLOSED_SCOPED or HOLD with exact evidence and stop generating
tasks; do not invent extra work.

## New chat entry message

Read AGENTS.md and this handoff in full, then the current canonical
handoff. You are the main PocketHost code executor, authorized for the
bounded overnight backlog under existing standing consent. Verify the recorded NUX-06 scoped closure and fresh runtime evidence.
Work through N1–N5 in
order where safe. Freeze all production frontend changes and preserve
the live BizPage and protected services. Check actual GitHub results,
continue on each incoming turn without asking for routine decisions,
and record exact receipts. No new scheduler or security sprint.
Report the final checkpoint and stop at clean scoped completion.
