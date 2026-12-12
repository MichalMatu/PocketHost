---
status: active
owner: core
last_reviewed: 2026-12-12
purpose: Current CF-P02 deployment and owner acceptance boundary
---

# PocketHost — current handoff

## CF-P02 — named publication (closed scoped)

**CLOSED_SCOPED / ACCEPTED — 12 December 2026.** Exact A8 LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`. Owner accepted functional publication and final Public access UX and explicitly requested scope closure. Named API, dedicated runit connector, exact-hostname dispatcher, durable publication and shared Static/Node/Python panel deployed. [Quality evidence](QUALITY_GATES.md#12-december--cf-p02-named-publication-preflight).

Owner screenshots showed all three distinct synthetic HTTPS markers at `cf-test-static.wreckscanner.pl`, `cf-test-node.wreckscanner.pl`, `cf-test-node1.wreckscanner.pl`; owner reported success after independent Static unpublish/republish instructions. Owner intentionally disabled Static and Python afterward. [remote readback](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-remote-readback-20261212-v1.json) verified zero exact DNS records and routes for both, one owned Node record/route. [guarded UX deployment](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-guarded-deploy-20261212-v2.json) PASS, exact LIVE, HTTPS Node marker before/after PASS, three Quick URLs/identities unchanged, Named identity/DNS/route unchanged, protected IleStoi.pl and PhotoMap.pl release/port/PID/start ticks and health unchanged. Preserve this final state; do not republish or delete fixtures without assignment.

UX: human-readable mode/domain labels, aligned fields, retained selections on conflict, explicit rejection messages, no automatic POST replay, clearer HTTPS status. [focused UX QA](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-qa-20261212-v3.json) 3/3 categories PASS (format, admin types, three UI test files); deployment UX-LOCK 210 paths PASS. [Static Test Lab](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-ux-after-static-20261212-v1.json) 3/3 at 390/768/1440, zero overflow/overlap/unlabeled/small controls/JS/console/request errors. Owner accepted the updated UX. Final automated Node/Python visual recapture not performed: existing Lab catalog admission allows one Node and exactly two Python, while synthetic fixtures enlarged inventories. Earlier visual baseline remains separate evidence.

Deferred, not a blocker to this accepted MVP: automatic ongoing HTTPS status re-verification in panel, expanded Lab admission and matched before/after fixture views, endurance/reboot/crash recovery, full regression, additional production cutover qualification. Owner acceptance is not a full release certificate. No CF-P03, Premium, migration, production DNS change, cleanup or new work authorized. Docs-only closeout requires no redeploy.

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
