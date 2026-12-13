---
status: active
owner: core
last_reviewed: 2026-12-13
purpose: Current release acceptance and immutable scoped evidence
---

# PocketHost — current handoff

## Local Agent Integration MVP — deployed scoped

**E2E_PASS / ACCEPTANCE_OPEN.** Last guarded LIVE `92a7978232a54a4a059746d6dc694bea4d04427b`. Owner accepted simplified layout, configured an independent private transport and confirmed real E2E. Managed task v1 refused before execution for 90 s budget; v2 at 120 s executed once with `pockethost-ready`. Local/remote receipt and panel counts 2/2 matched; no unresolved/orphan at that checkpoint. Full binding, QA, exact receipts, Lab observations (including unresolved mobile console events) and owner decisions: [immutable handoff](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/HANDOFF_NEXT_CHAT.md).

FR-01A candidate `dbb3d5c783d0ddfd92c6b3a7b109a4d66e7ce3b5` changes copied budget 90→120 and adds one focused test. [Previous receipt](https://github.com/MichalMatu/local-agent/blob/9f3dd510070b4bfa19e4907dffb447b6da8e00c6/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-la-pairing-budget-qa-20261213-v1.json) confirms exit 124 due to memory limit 768 MB (779.9 MB peak), not timeout. No terminal format/type/UI checks. Fresh queue comparison: 2330/2330 legacy, 2/2 managed, no unmatched tasks before dispatch. [FR-01A task](https://github.com/MichalMatu/local-agent/commit/0578e99154189c3a66e07527270c411f195a61e3) submitted with fresh owner/agent preflight and separate format, admin types and UI commands, 1024 MB cap. Result pending; do not replay. After PASS, preserve current docs when integrating code; use independent legacy transport for actual managed-only Pause/Resume/Stop/Start and raw console. No self-stop or old agent changes. See [release tracker](FINAL_RELEASE_ACCEPTANCE.md).

## CF-P03 — production readiness (closed scoped)

CLOSED_SCOPED; CF-P04/05 deferred separate. No real data transfer, DNS cutover or tunnel removal.

## CF-P02 — named publication (closed scoped)

CLOSED_SCOPED / ACCEPTED at `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`. Shared Named Tunnel, independent publish/unpublish and owner UX accepted. Preserve intended publication inventory (three Quick and one Node Named; Static/Python Named intentionally disabled). HTTPS/identity/protected service receipts and visual limits in immutable handoff.

## CF-P01 — temporary HTTPS handoff

CLOSED_SCOPED / ACCEPTED at `9acf85989aee83d44d2b566b0d5444c35dfb3918`. Production 19/19, Lab 4/4, owner acceptance; preserve existing sessions and evidence scope.

## Prior checkpoint — Hosting Recovery & Autostart

R01–R05 CLOSED_SCOPED / DEPLOYED_SCOPED at `d62dc05b`; physical reboot/crash after opt-in not certified. Preserve external services/data.

## Cloudflare publishing — approved direction

Shared feature module, FAST FLOW, stable UX; no migration, premium or expansion in final release engineering.

## Recovery R01 audit / R02 implementation order

[Recovery plan](MVP_EXECUTION_PLAN.md#hosting-recovery--autostart). Durable intent, verified process absence, bounded attempts, independent boot/crash opt-ins; no GET effects/new supervisor.

## Historical evidence index

[Complete 13 December handoff](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/HANDOFF_NEXT_CHAT.md) preserves previous exact receipts, owner decisions and limitations; [checkpoints](checkpoints/README.md), [quality evidence](QUALITY_GATES.md).

## Next-session prompt

Read [release tracker](FINAL_RELEASE_ACCEPTANCE.md), [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md) and [transport](LOCAL_AGENT_TERMUX.md). Resolve pending FR-01A result before additional A8 work; continue FR-02 independently. No FR-04/05, new feature or public release until supervisor gate.
