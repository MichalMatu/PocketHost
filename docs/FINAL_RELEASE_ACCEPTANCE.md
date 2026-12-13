---
status: active
owner: product
last_reviewed: 2026-12-13
purpose: Durable FR-01–FR-03 engineering and release quality checkpoint
---

# Final release acceptance

**FR-01–FR-03 IN_PROGRESS — 13 December 2026.** Owner authorized engineering acceptance, no new features. Base main `0315bf380be128d333c6c4ffbd4606812f73531b`; historical A8 LIVE `92a7978232a54a4a059746d6dc694bea4d04427b`. Release candidate not yet established. FR-04 Fresh Install and FR-05 whole-product acceptance separate.

## FR-01 — Local Agent

- FR-01A: candidate `dbb3d5c783d0ddfd92c6b3a7b109a4d66e7ce3b5`, two files, one code line (90→120 s) and focused assertion. [Prior QA](https://github.com/MichalMatu/local-agent/blob/9f3dd510070b4bfa19e4907dffb447b6da8e00c6/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-la-pairing-budget-qa-20261213-v1.json) exit 124, `command_memory_limit`, 768 MB cap / 779.9 MB peak, not timeout; real E2E and local/remote receipt PASS remain valid. No terminal format/type/UI PASS. [New exact-SHA task](https://github.com/MichalMatu/local-agent/commit/0578e99154189c3a66e07527270c411f195a61e3) published on legacy transport: fresh guarded preflight, separate format/admin types/UI stages, 1024 MB cap. Result pending; never replay unknown. Integrate after PASS retaining current docs.
- FR-01B: actual new-only Pause/Resume/Stop/Start, raw console and legacy continuity open. Verify empty managed queue, owned service, recovery before Stop; legacy transport is external operator. No self-stop.
- FR-01C: owner accepted simplified setup/Overview and real pairing. Visual nonblocking observations in [prior handoff](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/HANDOFF_NEXT_CHAT.md). No repeat of accepted E2E/retention.

GitHub queue preflight at legacy `c40f0544328d1caf3369efec13e5827bc00e9da8` and managed `41e8c967559aea9fd8426c4e5a68e20e352ba615`: 2330/2330 and 2/2 addressed request/result pairs, zero unmatched before dispatch. Actual LIVE/ownership/health fresh result pending.

## FR-02 — Engineering audit

- P1 confirmed source gate defect: hot-path documentation exceeds configured budgets: AGENTS 9918/9216 B, START_HERE 3444/3072 B, HANDOFF 16448/6144 B, QUALITY_GATES 23362/8192 B. Compact current references, preserve exact immutable full source, no gate/budget changes. Qualification pending full foundation gate. Align stale Local Agent status.
- Initial installer source review: official Termux prerequisites, clean-path guards, public source clone, both lockfiles, standalone bootstrap prepares disabled bundled Agent, no private dev repository needed. Incomplete install requires manual inspection; physical installation not qualified.
- Remaining: module boundaries/duplication, Knip/dependency reachability, current security model (secret handling, paths, commands, ownership, private transport, no WAN), lifecycle/recovery, installer details, branch inventory/licensing. Fix P0/P1 only; defer P2. No general refactor/new security system.

## FR-03 — Release gate

Pending stable candidate. Existing `check:all` = foundation static (structure/docs/boundaries/budgets), source (markdown/format/root lint/types), coverage backend (75/78/78), admin lint/build (includes TypeScript), frontend regression. Native Python tests invoked by `tests/quality/local-agent-native.test.mjs` within backend; no duplicate native run. UX-LOCK mandatory; separate guarded deployment/readback after qualification. Record terminal category receipts, SHA, coverage, justified SKIP and unresolved P0/P1. No final release PASS until every gate passes.

## Scope and next action

Continue independent FR-02 source review while FR-01A runs; resolve result before additional A8 tasks. Keep old agent, protected services, data and publications unchanged. No CF-P04/05, migrations, public panel, Premium, new features, fresh install on A8, reboot or public release. End with CLOSED / READY_FOR_FRESH_INSTALL only after all engineering gates pass. See [handoff](HANDOFF_NEXT_CHAT.md), [quality gates](QUALITY_GATES.md) and [installation](INSTALLATION.md).
