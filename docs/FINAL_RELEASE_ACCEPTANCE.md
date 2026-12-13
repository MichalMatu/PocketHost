---
status: active
owner: product
last_reviewed: 2026-12-13
purpose: Durable FR-01–FR-03 engineering and release quality checkpoint
---

# Final release acceptance

**FR-01–FR-03 IN_PROGRESS — 13 December 2026.** Owner authorized engineering acceptance, no new features. Base main `0315bf380be128d333c6c4ffbd4606812f73531b`; historical A8 LIVE `92a7978232a54a4a059746d6dc694bea4d04427b`. Release candidate not yet established. FR-04 Fresh Install and FR-05 whole-product acceptance separate.

## FR-01 — Local Agent

- FR-01A focused format/admin types/UI [PASS](https://github.com/MichalMatu/local-agent/commit/0ffe837d50ac29849b6c0d04c34c37417036a788); merged as `106a27c3ff9287a9681dbc6171086f5adf679512`, pending release deployment. FR-01B [actual lifecycle/raw console PASS](https://github.com/MichalMatu/local-agent/commit/e168ad0320044001bc51ab268ba8cbbde25d7b71): Pause, Stop, Start, Resume, byte-exact log and 48 incremental bytes; protected process identities unchanged, both agents running and intake active. First attempt failed before mutation due to diagnostic PID parser, corrected independently.
- FR-01C: owner accepted simplified setup/Overview and real pairing. Visual nonblocking observations in [prior handoff](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/HANDOFF_NEXT_CHAT.md). No repeat of accepted E2E/retention.

GitHub queue preflight at legacy `c40f0544328d1caf3369efec13e5827bc00e9da8` and managed `41e8c967559aea9fd8426c4e5a68e20e352ba615`: 2330/2330 and 2/2 addressed request/result pairs, zero unmatched before dispatch. Fresh guarded ownership/HTTP/protected preflight PASS before and after actual lifecycle; LIVE remains unchanged.

## FR-02 — Engineering audit

- P1 confirmed source gate defect: hot-path documentation exceeds configured budgets: AGENTS 9918/9216 B, START_HERE 3444/3072 B, HANDOFF 16448/6144 B, QUALITY_GATES 23362/8192 B. Compact current references, preserve exact immutable full source, no gate/budget changes. Fixed in `e19ba4fb34aa6f854254626ea8ed4f6ea5c14d94`; full foundation gate pending.
- Initial installer source review: official Termux prerequisites, clean-path guards, public source clone, both lockfiles, standalone bootstrap prepares disabled bundled Agent, no private dev repository needed. Incomplete install requires manual inspection; physical installation not qualified.
- P0 source finding: generic file API could read/export managed Agent credentials or mutate its owned state under HOME. Narrow path/ancestor guards and synthetic tests committed as `3e6f46486fbe0bcffb47f413c211b8f1150477ca`; QA pending. No actual token read or runtime change. Not a same-UID isolation claim.
- Branch inventory: Local Agent feature and Python feature branches fully merged; CF-P02 QA fixture branch has one unique fixture commit, preserve all branches. Bundled Agent Apache-2.0 provenance recorded.
- Source review: private account credentials outside generic roots, managed Git credential handling and explicit lifecycle ownership reviewed; no new auth, WAN or installer scope. Existing shared modules retained. Remaining Knip and npm audit (root/admin), assess findings and qualify exact source. No claim of audit completion.

## FR-03 — Release gate

Pending stable candidate. Existing `check:all` = foundation static (structure/docs/boundaries/budgets), source (markdown/format/root lint/types), coverage backend (75/78/78), admin lint/build (includes TypeScript), frontend regression. Native Python tests invoked by `tests/quality/local-agent-native.test.mjs` within backend; no duplicate native run. UX-LOCK mandatory; separate guarded deployment/readback after qualification. Record terminal category receipts, SHA, coverage, justified SKIP and unresolved P0/P1. No final release PASS until every gate passes.

## Scope and next action

FR-01 functional PASS; FR-02 targeted synthetic test, static checks and dependency audit next, then stable FR-03 candidate and single full release qualification. Resolve terminal results before new A8 task. Keep old agent, protected services, data and publications unchanged. No CF-P04/05, migrations, public panel, Premium, new features, fresh install on A8, reboot or public release. End with CLOSED / READY_FOR_FRESH_INSTALL only after all engineering gates pass. See [handoff](HANDOFF_NEXT_CHAT.md), [quality gates](QUALITY_GATES.md) and [installation](INSTALLATION.md).
