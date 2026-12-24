---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Minimal guarded A8 code, QA and deployment discipline
---

# Guarded iteration

The owner granted standing approval for necessary **non-destructive** PocketHost tests, lint, formatting, typechecks, builds and guarded DEV deployments. This does not authorize customer-data operations, unrelated services, Local Agent upgrades, physical reboot, public/WAN changes, off-device transfers or destructive restore.

Use the [paired A8 transport](tooling/LOCAL_AGENT_FLOW.md). The A8 owns project execution, QA and deployment. Keep Mac observations within the [Test Lab contract](TEST_LAB.md). Chat Bridge resumes Dot only. No device scheduler.

## UX-LOCK after accepted closeout

The immutable accepted UX baseline and mandatory source gate are defined in [root AGENTS](../AGENTS.md). `scripts/quality/check-ux-lock.mjs` runs in changed-source planning and the normal deployment/sync entrypoints before changes to the live checkout. An older live script does not contain this guard until normal guarded synchronization; do not invoke it directly or use HMR as a bypass. No pre-existing CSS review flag waives the lock. Feature-local UI uses accepted component patterns: native cards/actions, one canonical screen/tab and one header Refresh. Before/after read-only Mac Test Lab for affected routes at 390/768/1440, with delayed-read checks when loading is touched; no new overflow, overlaps, unlabeled controls, console/request errors or loading movement. Do not open a redesign sprint for unrelated observations. The lock is source policy, not a security sandbox. Any foundation/dependency exception is an independent owner decision with new acceptance evidence. Tooling-only UX-LOCK qualification requires A8 QA, not a panel restart.

## FAST FLOW — targeted QA by default (5 December)

Owner direction: the A8 is resource-constrained; avoid repeated or broad QA.
Owner refinement (9 December): group related fixes into a larger coherent, reviewable packet before a single exact-SHA targeted QA receipt and one guarded deployment. Audit dependencies while QA runs without modifying the tested snapshot. Plan named tests once for the packet; do not repeat already qualified checks on unchanged scope. Keep mandatory gates, fail closed on unknown or failed receipts, and reserve full regression for the release checkpoint. No background scheduler, test omission or automatic deployment on partial success.
Use the mapped dependency graph as an impact inventory, not as an instruction
to run every transitive UI test. For routine feature-local work, explicitly
name the relevant changed/mapped test files with
`--approved-test-files=<comma-separated-repository-relative-paths>` alongside
the required exact SHA and selected categories. The runner records selected
and deferred mapped tests; a focused PASS is not a full regression PASS.
Do not omit changed test files in a selected category or narrow mandatory
reviewed foundation regressions. Use incremental typechecking when contracts
change; defer broad regression, coverage and standalone builds to an explicit
release checkpoint. On a test-only fix, rerun only the affected file and
carry forward unchanged scoped evidence; no blanket requalification.

Commit/push must not trigger QA, builds or deployment; do not install new
pre-commit, post-commit, pre-push, post-checkout or CI test hooks. Inspect
effective local Git hooks on the selected A8 before changing any existing
hook; do not modify unrelated/global hooks. GitHub transport commits only
deliver source or an explicitly addressed one-shot task. Deployment performs
operational readback only, no tests. Preserve exact-source, ownership,
UX-LOCK and rollback guards. The owner removed the active/uncertain-publication
restart refusal on 5 December. Do not require zero sessions or successful
publication inventory reads before or after deploying. New static Quick Tunnels are owned by the independent detached worker since
`cbb16b7`; panel deployments must leave that worker running. Do not separately
unpublish/republish. Two real static publications retained their URLs and HTTPS
through a verified same-source panel restart at `cbb16b7`.

Before a handoff, check that the active goal matches the owner's requested product. Keep technical qualification, guarded deployment and signed-in acceptance separate; none substitutes for another. Do not spend repeated cycles qualifying an old pilot restriction as if it were the intended experience. For checker changes, prove that the **activation helper's actual loaded checker** accepts the exact reviewed candidate and rejects an unrelated edit in a read-only preflight, preserving the original baseline. Catch checkout-versus-staged-checker mismatches before requesting a restart.

## When runtime code changes again

1. Pin public `main` for reference. Establish the exact private Standalone source separately. Ensure a clean registered A8 QA checkout, confirm the actual deployed SHA, panel ownership, PID/start ticks, LAN HTTP, protected-service state and rollback eligibility. Never trust a historic live SHA.
2. Run relevant **separate** SHA-pinned A8 QA using `scripts/dev/verify-changed.mjs` and a verified ancestor, `--execute`, exact 40-hex `--approved-head` and selected `--approved-checks`. Available categories: `format,structure,boundaries,docs,markdown,root-lint,admin-lint,root-types,admin-types,node,ui,syntax`. Retain terminal receipts; use the smallest useful scope.
3. For an accepted private Standalone candidate, follow the [paired stage and activation sequence](tooling/LOCAL_AGENT_FLOW.md#standard-development-flow) and the [latest receipt](HANDOFF_NEXT_CHAT.md#current-a8-state). Never substitute a public main deployment. Keep QA out of deployment. Require terminal exact-SHA live owner/PID/ticks/HTTP and protected-service readback.
4. If a task is absent, UNKNOWN, interrupted or guard-failed, mark **HOLD**; never automatically replay or skip an unverified result. Do not overlap tasks on the same A8 resource.

For the reviewed global `apps/admin/src/index.css` modification, pass `--reviewed-index-css` to the exact-SHA QA runner. The flag requires format, admin-types and UI checks, preserves all unrelated manual-review gates and reports `visualAcceptance: PENDING_BEFORE_AFTER`. Capture a matching read-only baseline before guarded deployment; run a separate A8 build and compare matching after screenshots before closing the UX change. The flag does not authorize stylesheet deletions or certify geometry.

**FAST DEV iteration (owner direction, 2 December):** complete one UX section at a time, then perform one guarded A8 panel refresh for parallel owner review. Full QA and standalone build are deferred to the final checkpoint. Fast DEV releases remain unqualified; preserve exact SHA, clean owned checkout, private LAN HTTP, rollback, protected services and hosted inventories. The 5 December owner direction supersedes the earlier publication refusal: a publication must not block a guarded panel restart. Do not bypass HMR scope rules. Record each deployed SHA and feedback; final exact-SHA QA/build and visual acceptance remain required.

**Docs-only work:** commit to Git only; no A8 tests, builds, refresh or deployment. Passing G2 on one source SHA does not automatically certify newly changed runtime code or a new live installation.
