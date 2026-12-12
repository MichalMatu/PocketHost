---
status: active
owner: core
last_reviewed: 2026-12-12
purpose: Current CF-P02 deployment and owner acceptance boundary
---

# PocketHost — current handoff

## CF-P02 — named publication (in progress)

**DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE.** Exact production LIVE `aa48be1bb56ca04c32d0eddd99820f1d0b92066d`; qualified Lab-only descendant `19962e489edccaf68f613cddc02c5a752ba0643d`. Named API, dedicated runit connector, shared exact-hostname dispatcher, durable publication and common Public access for Static/Node/Python deployed. [Receipts](QUALITY_GATES.md#12-december--cf-p02-named-publication-preflight): focused A8 QA PASS, UX-LOCK 209 paths PASS, all three Quick identities/URLs and protected services unchanged. Lab REVIEW resolved: 6/6 A8 checks and 6/6 targeted Mac observations PASS. No product redeploy needed.

[Fresh A8 LIVE and hostname admission](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-hostname-admission-20261212-v1.json) PASS: panel healthy; exact DNS names `cf-test-static.wreckscanner.pl`, `cf-test-node.wreckscanner.pl`, `cf-test-python.wreckscanner.pl` each had zero exact records; zone/DNS/tunnel reads PASS, write permissions unverified. No public mutations.

**Owner approved real test on 12 December. BLOCKED_EXTERNAL: Cloudflare credential write permission.** [Real smoke](https://github.com/MichalMatu/local-agent/blob/e91711f92584da85bf38a2da4b5ea0fc55aec9db/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-real-named-smoke-20261212-v3.json): all three isolated fixtures running, local HTTP markers 3/3 PASS, first Static Named publication refused (HTTP 409 / cloudflare-permission-denied). [Post-refusal readback](https://github.com/MichalMatu/local-agent/blob/e91711f92584da85bf38a2da4b5ea0fc55aec9db/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-permission-refusal-readback-20261212-v1.json): same account, local tunnel name reserved with null ID, no remote owned tunnel, no Named publications or test DNS records. Owner must grant account Cloudflare Tunnel Edit and zone DNS Edit (wreckscanner.pl) while preserving existing reads/account. Never log token. Resume existing fixtures only: Static `site-bb26768f3e454f2ea64eb5ec85797104` port 19082; Node `node-a28bf28cad6449b6834a38d4d0e926fb` port 19301; Python `python-58c84c6afa164471b2809322021dfe9c` port 19402. Exact releases in readback. Recheck ownership/collisions; one tunnel, three HTTPS markers, independent Static unpublish/republish. Preserve existing Quick Tunnels and production services; no reboot, migration, CF-P03 or full regression claim.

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
