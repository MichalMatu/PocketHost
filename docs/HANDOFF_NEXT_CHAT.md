---
status: active
owner: core
last_reviewed: 2026-12-12
purpose: Current CF-P02 implementation and CF-P01 acceptance boundary
---

# PocketHost — current handoff

## CF-P02 — named publication (in progress)

**IMPLEMENTATION_IN_PROGRESS / NOT QUALIFIED.** CF-P02 only: dedicated remotely managed A8 Named Tunnel, existing saved account, exact-hostname shared origins, Public access mode for Static/Node/Python. No real Cloudflare writes, deployment, package installation or CF-P03.

[Fresh A8 preflight](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-preflight-20261212-v1.json) PASS: clean DEV/QA, exact LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`, protected baseline, one intentional Quick publication per runtime with identity/URL baseline. Preserve these sessions.

[Connector capability](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-connector-capability-20261212-v2.json) PASS: cloudflared 2026.11.1 supports token-file; runit available, dedicated name vacant. First transport attempt rejected before execution for budget.

[Static QA](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-static-qa-20261212-v1.json) at `0a16f1f7176e51b1c51ad545d85ca0cdc7ec972d`: 9/12 PASS; format, structure, docs failed. Correct these, exact-SHA types and focused runtime/UI QA, UX-LOCK and before/after Test Lab; compare all three retained Quick identities/URLs. No routine decision needed. Real test requires grouped owner approval for three isolated projects and verified test subdomains (not IleStoi.pl or PhotoMap.pl). No public mutations yet.

## CF-P01 — temporary HTTPS handoff

**CLOSED_SCOPED / ACCEPTED.** Exact LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`; tooling QA `536bcf09b16a0cd6aac6d191744f3dd019b2e609`. [Receipts](QUALITY_GATES.md#12-december--cf-p01-temporary-https-parity): 19/19 production checks, 4/4 Lab checks, 27 observations. Owner accepted Node/Python manual publish/HTTPS/unpublish; automated receipts unavailable. Static real HTTPS marker and cleanup PASS. Final [read-only inventory](https://github.com/MichalMatu/local-agent/commit/817eac5cf31f76a81bc563d8862e5639604d660c) confirms intentional counts 1/1/1; CF-P02 preflight records individual identities and URLs. Preserve all. No production migration authorized.

## Prior checkpoint — Hosting Recovery & Autostart

R01–R05 CLOSED_SCOPED / DEPLOYED_SCOPED. Exact prior LIVE `d62dc05b`; protected services unchanged, four owned workloads running HTTP 200, BizPage staged/stopped. All five recovery opt-ins enabled; no pending attempt. Physical reboot/crash after opt-in not certified. [Receipts](QUALITY_GATES.md#12-december--recovery-mvp-closeout).

## Cloudflare publishing — approved direction

[Roadmap](CLOUDFLARE_ROADMAP.md#12-december--source-audit-and-unified-product-direction): FAST FLOW/80-20, shared feature module, stable geometry and UX-LOCK, one coherent packet. No speculative infrastructure, migration, billing or CF-P03. Separate approval for real data transfer/DNS cutover.

## Recovery R01 audit / R02 implementation order

[Recovery plan](MVP_EXECUTION_PLAN.md#hosting-recovery--autostart). Common policy, durable intent, verified process absence, bounded attempts, independent boot/crash opt-ins; no GET effects/new supervisor.

## Historical evidence index

[Full immutable 12 December handoff](https://github.com/MichalMatu/PocketHost/blob/0a16f1f7176e51b1c51ad545d85ca0cdc7ec972d/docs/HANDOFF_NEXT_CHAT.md) retains all earlier checkpoint headings, decisions and receipts. [Checkpoints](checkpoints/README.md), [quality evidence](QUALITY_GATES.md).

## Next-session prompt

Read [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [MVP](MVP_EXECUTION_PLAN.md), [UX](UX_EXECUTION_PLAN.md), [FAST FLOW](DEV_ITERATION.md), [transport](LOCAL_AGENT_TERMUX.md) and [Python plan](PYTHON_HOSTING_PLAN.md). Verify fresh main, A8 LIVE and empty queue. GitHub Connector + paired Local Agent only. No competing tasks, blind replay or unapproved data/public changes.
