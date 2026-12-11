---
status: stable
owner: core
last_reviewed: 2026-12-11
purpose: Python UX F13a qualification and continuation boundary
---

# Python UX handoff — 11 December

F01–F13a CLOSED_SCOPED; S12 DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE.
Last qualified and deployed source `2988823e155d5a88bd83afa02e9bd5b2b8c6a8f3`; prior deployed baseline
`bc25890cd64f7b87bf120b10b55187586111b909` (F12).
The handoff is a docs-only descendant, not a new deployed version.

## Evidence

- [F13a QA v1](https://github.com/MichalMatu/local-agent/commit/54f45d032deed018808f9a948ba867ee1876f691): HOLD, unmapped test selected; no checks executed.
- [QA v2](https://github.com/MichalMatu/local-agent/commit/4e4140377148c34b2627bf12476a80c41eea73d9): format FAIL in three files; structure, docs, boundaries, lint PASS; types and functional checks SKIP.
- [QA v3](https://github.com/MichalMatu/local-agent/commit/72abec6fe3df3a4d12ec8652fd46d0536c266dda), task `pockethost-a8-ux-f13a-qa-20261210-v3`, done/0, 10 December 21:10:56 UTC: 11/11 checks PASS on exact source, five focused test files (code budgets, Python runtime, HTTP, workflow, UI), 16 mapped files deferred. Prior formatting-only fix retained; no gate weakened.
- [Guarded deployment](https://github.com/MichalMatu/local-agent/commit/31376ee5c7ce82daa3441765d69403f6ff79bc09), task `pockethost-a8-ux-f13a-deploy-20261210-v1`, done/0, 21:15:57 UTC: UX-LOCK 201 paths PASS, exact LIVE/clean checkout, HTTP reachable, protected services unchanged.
- [Mac read-only result](https://github.com/MichalMatu/local-agent/commit/e7e1f1dbee75b402f6a10ece9b0dd3297e2a0660), task `pockethost-mac-ux-f13a-after-20261210-v1`, done/0, 21:27:09 UTC: exact tool/live SHA, 9/9 catalog/create views on three viewports, 1/1 API GET, zero measured UI errors. Populated project detail not observed.
- No new complete regression after F09 (254/254 files, 827 backend PASS, 3 SKIP); refer to [quality gates](../QUALITY_GATES.md). Owner hands-on acceptance and actual runtime metrics remain unverified.

## Architecture and continuation

F13a changes only the existing Python runtime archive, serial workflow, HTTP contract, feature-local client/Settings and associated tests. Exact expected candidate is required; archive is atomic rename to private `.retired`, retaining source, settings and all release directories. The common directory-scoped root lifecycle lock excludes stage/prepare/runtime operations. No recursive deletion, no service commands. Runtime record, service/registry collision, nonempty data, partial preparation or unexpected release entries refuse archive. Tested with disposable fixture trees, not owner projects. Existing UI can offer archive for a not-provisioned project whose preparation is not known; backend refusal remains authoritative. Prepared and provisioned projects are not supported yet.

F13b **NOT STARTED**. Start with read-only audit of `PythonProjectRuntime`, `PythonRunitLifecycle`, `PythonRunitUnit`, `TermuxServiceAdmin` and registry/retirement contracts. Determine how to retain project/data/logs and release an exact verified stopped unit/port safely; do not call the Node-specific retirement method with a Python ID. Account for partial preparation/session/switch markers and unknown outcomes. Implement smallest coherent scope with fixture positive/refusal tests; no actual owner archive, deletion, live-data migration, foreign/protected service operation or WAN changes. Preserve recovery evidence. Finish with targeted exact-SHA QA, guarded deploy and read-only visual verification, then a separately scoped full release regression if authorized. Real app owner acceptance remains separate.

## Resume

Read [current handoff](../HANDOFF_NEXT_CHAT.md), [root rules](../../AGENTS.md), [entrypoint](../START_HERE.md), [MVP](../MVP_EXECUTION_PLAN.md), [architecture](../ARCHITECTURE.md), [Python plan](../PYTHON_HOSTING_PLAN.md), [transport](../LOCAL_AGENT_TERMUX.md), [Fast Flow](../DEV_ITERATION.md) and nearest scoped AGENTS.md.

GitHub Connector plus exact paired Samsung A8 Termux Local Agent only; Mac exception is read-only Test Lab. QA and DEV are existing registered checkouts; no sandbox, Codex, Work, GitHub Actions or schedulers. No new unrelated scope. Last control observation at `6967f0cbeea809bd29f4afbbd191188d4a9d2010`: all three F13a task receipts terminal DONE, no added tasks since Mac after publication. This does not certify fresh device health or global queue state. At resume resolve current main and inspect current relevant queue, exact live source, ownership, clean checkouts and rollback before any effect. Reuse accepted exact task templates; never replay an unknown outcome.

Handoff follows the Local Agent skill library pinned to `c5fb3655e79d8637f16f72564850c612a5f52f9b`: preflight, documentation and architecture audit, verification, checkpoint, handoff. No new QA or deployment for this documentation-only transfer; PocketHost rules take precedence over the Local Agent repository's own Python handoff generator.
