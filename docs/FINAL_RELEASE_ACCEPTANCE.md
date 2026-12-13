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
- P0 source finding: generic file API could read/export managed Agent credentials or mutate its owned state under HOME. Narrow path/ancestor guards and synthetic tests committed as `3e6f46486fbe0bcffb47f413c211b8f1150477ca`; A8 focused test 4/4 PASS and root TypeScript PASS; formatting correction pending final source gate. No actual token read or runtime change. Not a same-UID isolation claim.
- Branch inventory: Local Agent feature and Python feature branches fully merged; CF-P02 QA fixture branch has one unique fixture commit, preserve all branches. Bundled Agent Apache-2.0 provenance recorded.
- Source review: private account credentials outside generic roots, managed Git credential handling and explicit lifecycle ownership reviewed; no new auth, WAN or installer scope. Existing shared modules retained. A8 [FR-02 receipt](https://github.com/MichalMatu/local-agent/commit/4a76e14c45b8a6c2523986b209824214c5dd1714): structure/docs/boundaries PASS, code budget FAIL (Local Agent interaction suite 37682 > 32768 B). Split unchanged raw-console cases into a separate suite with shared fixture data; no tests removed, no limit changed. Direct `.bin`/npm CLI invocation failed (Prettier, TypeScript, Knip); use pinned package entrypoints as in prior A8 QA. Root/admin npm audit each reports 14 findings; cross-spawn critical is Windows-only and dev-only, root high markdown tooling dev-only, admin high ws dev-only via jsdom. [A8 recovery receipt](https://github.com/MichalMatu/local-agent/commit/c0310515036b9276e5ab5a23336a0da165cc1cef): UX-LOCK 213/213, code budgets PASS, root types PASS, split UI 22/22 PASS, production-only npm audits root/admin 0 vulnerabilities. Format found one test file; fix whitespace only. Knip 6.43.0 fails on Android native oxc-resolver (`__emutls_get_address` missing); advisory analysis BLOCKED_PLATFORM, not a check:all release gate. No unsafe dependency/runtime changes or claim of Knip PASS. Defer separate compatible tooling review; no manifest/lock changes under UX-LOCK. Existing embedded Metric skeleton emits React DOM-nesting warning in SPA tests, 22/22 pass; no visual redesign, track nonblocking.

## FR-03 — Release gate

A8 [source qualification receipt](https://github.com/MichalMatu/local-agent/blob/88b5de6deff8de8baf0b4d413a94f0c95b991e5c/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-fr03-release-source-20261213-v1.json): UX-LOCK 213/213, all foundation gates, root/admin types and admin lint PASS (3 existing refresh warnings). Markdown 3 errors, Prettier 4 files, root ESLint includes gitignored external `.tmp` snapshots (26833 reported errors, truncated output). Align root lint scratch exclusions with `.gitignore` (`.tmp/`, `.test-lab/`; no tracked files under either at audited SHA), preserve all rules and tracked-source checks; no deletion. Obtain exact formatter diff on A8 and recheck failed gates only. Pending stable candidate. Existing `check:all` = foundation static (structure/docs/boundaries/budgets), source (markdown/format/root lint/types), coverage backend (75/78/78), admin lint/build (includes TypeScript), frontend regression. Native Python tests invoked by `tests/quality/local-agent-native.test.mjs` within backend; no duplicate native run. UX-LOCK mandatory; separate guarded deployment/readback after qualification. Record terminal category receipts, SHA, coverage, justified SKIP and unresolved P0/P1. No final release PASS until every gate passes.

## Scope and next action

FR-01 functional PASS; FR-02 focused protection, budget repair, split UI and production dependency audit PASS; formatting and full source gate next. Knip advisory BLOCKED_PLATFORM tracked separately. FR-03 source checks and full release qualification pending. Resolve terminal results before new A8 task. Keep old agent, protected services, data and publications unchanged. No CF-P04/05, migrations, public panel, Premium, new features, fresh install on A8, reboot or public release. End with CLOSED / READY_FOR_FRESH_INSTALL only after all engineering gates pass. See [handoff](HANDOFF_NEXT_CHAT.md), [quality gates](QUALITY_GATES.md) and [installation](INSTALLATION.md).
