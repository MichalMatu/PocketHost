---
status: active
owner: core
last_reviewed: 2026-12-12
purpose: Local Agent Integration MVP owner acceptance and preserved CF-P03 closeout
---

# PocketHost — current handoff

## Local Agent Integration MVP — deployed scoped

**READY_FOR_OWNER_ACCEPTANCE / DEPLOYED_SCOPED — 12 December 2026.** Exact A8 LIVE `9b0f9aea05f02fc1360a6530fd5ae90a567e48f0`. Code on main, standard installer preparation, native/host/API/UI targeted QA and guarded deployment complete. Existing independent A8 agent remains the development transport, verified running and unchanged; current A8 is intentionally not a fresh managed installation. No new private repository, real managed service activation, credential transfer, history migration or cutover performed. [Qualification and receipts](QUALITY_GATES.md#12-december--local-agent-integration-mvp).

Owner acceptance: use a fresh separately approved Termux/PocketHost installation prepared by the standard installer, or separately approve an independently operated isolated staging procedure (never rerun the fresh installer or replace the active transport on A8). Create an empty private GitHub repository without README/license initialization, authorize the selected repository for Contents read/write with a fine-grained token if the existing account credential is insufficient, and separately authorize GitHub Connector. In Local Agent select the repository, Save & Start, copy the pairing instructions. Publish a unique exact-target harmless v1 task and confirm one execution and authoritative local/remote receipt. Never share credentials in chat or task files. Production cutover and old-ledger cleanup are separate owner decisions. Do not start Remote Panel Access or other roadmap work without assignment.

CF-P04/05 remain deferred independently.

## CF-P03 — production readiness (closed scoped)

**CLOSED_SCOPED — 12 December 2026.** Audited exact main `796733384f52cbbc74c137c1bb3589d7b3874296`, docs-only descendant of independently verified A8 LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`. No source changes, deployment, restart, publication mutation or migration. Existing durable Named store, dedicated runit autostart, startup dispatcher, Recovery policy/adapters and apex support checked. [Preflight](https://github.com/MichalMatu/local-agent/blob/86fe5c71f20f4a2247d03bddd34f3e8832c74aaf/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p03-readiness-readonly-20261212-v2.json) confirms owned panel/HTTP, baseline-attested protected services, three enabled running runit units and three executable Termux boot scripts; [diagnostic](https://github.com/MichalMatu/local-agent/blob/b6b80f89e90539ad86efd888844800aaa68b059b/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p03-inventory-diagnostic-20261212-v1.json) confirms Named Node dispatcher HTTP 200/exact fixture marker; IleStoi.pl, PhotoMap.pl, Orbit and Between running HTTP 200 with both recovery options true and no pending attempts. No new test suite required.

Current inventory differs from historical CF-P02 receipt: Static/Python Quick URLs unchanged, Node Quick now stopped (no URL); one Named Node ready/running, Static/Python Named remain off. Owner explicitly confirmed on 12 December that Node Quick was intentionally disabled; the inventory difference is resolved, not a regression. No CF-P03 action changed it. BizPage detail reports source-staged, desired running, both recovery options on; Named Node fixture detail reports source-staged, desired running, both recovery options off, despite working dispatcher. Do not equate detail state with verified process state. Do not republish, stop or alter fixtures without explicit scope. Preserve the current publication inventory; no additional tunnels need activation. Physical device reboot/crash and actual apex cutover not certified; no boot permission proof. No source blocker found for planned Python services. Scoped readiness is closed on the existing evidence and owner confirmation of the intentional Quick state; this is not owner acceptance of a physical reboot, crash recovery or live apex test. [Quality evidence](QUALITY_GATES.md#12-december--cf-p03-production-readiness).

Owner deferred CF-P04 (one-time migration) and CF-P05 (production acceptance) as a separate optional operational assignment, not a gate for further product development. No data transfer, DNS changes or tunnel removal until separately approved. Next development direction is Local Agent Integration MVP; see [roadmap](ROADMAP.md).

## CF-P02 — named publication (closed scoped)

**CLOSED_SCOPED / ACCEPTED — 12 December 2026.** Exact A8 LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`. Owner accepted functional publication and final Public access UX and explicitly requested scope closure. Named API, dedicated runit connector, exact-hostname dispatcher, durable publication and shared Static/Node/Python panel deployed. [Quality evidence](QUALITY_GATES.md#12-december--cf-p02-named-publication-preflight).

Owner screenshots showed all three distinct synthetic HTTPS markers at `cf-test-static.wreckscanner.pl`, `cf-test-node.wreckscanner.pl`, `cf-test-node1.wreckscanner.pl`; owner reported success after independent Static unpublish/republish instructions. Owner intentionally disabled Static and Python afterward. [remote readback](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-remote-readback-20261212-v1.json) verified zero exact DNS records and routes for both, one owned Node record/route. [guarded UX deployment](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-guarded-deploy-20261212-v2.json) PASS, exact LIVE, HTTPS Node marker before/after PASS, three Quick URLs/identities unchanged, Named identity/DNS/route unchanged, protected IleStoi.pl and PhotoMap.pl release/port/PID/start ticks and health unchanged. Preserve this final state; do not republish or delete fixtures without assignment.

UX: human-readable mode/domain labels, aligned fields, retained selections on conflict, explicit rejection messages, no automatic POST replay, clearer HTTPS status. [focused UX QA](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-qa-20261212-v3.json) 3/3 categories PASS (format, admin types, three UI test files); deployment UX-LOCK 210 paths PASS. [Static Test Lab](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-ux-after-static-20261212-v1.json) 3/3 at 390/768/1440, zero overflow/overlap/unlabeled/small controls/JS/console/request errors. Owner accepted the updated UX. Final automated Node/Python visual recapture not performed: existing Lab catalog admission allows one Node and exactly two Python, while synthetic fixtures enlarged inventories. Earlier visual baseline remains separate evidence.

Deferred, not a blocker to this accepted MVP: automatic ongoing HTTPS status re-verification in panel, expanded Lab admission and matched before/after fixture views, endurance/reboot/crash recovery, full regression, additional production cutover qualification. Owner acceptance is not a full release certificate. At CF-P02 closure no later work was authorized; CF-P03 was subsequently assigned separately. No Premium, migration, production DNS change or cleanup authorized. Docs-only closeout requires no redeploy.

## CF-P01 — temporary HTTPS handoff

**CLOSED_SCOPED / ACCEPTED.** Exact LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`; tooling QA `536bcf09b16a0cd6aac6d191744f3dd019b2e609`. [Receipts](QUALITY_GATES.md#12-december--cf-p01-temporary-https-parity): 19/19 production checks, 4/4 Lab checks, 27 observations. Owner accepted Node/Python manual publish/HTTPS/unpublish; automated receipts unavailable. Static real HTTPS marker and cleanup PASS. Final [read-only inventory](https://github.com/MichalMatu/local-agent/commit/817eac5cf31f76a81bc563d8862e5639604d660c) confirms intentional counts 1/1/1; CF-P02 preflight records individual identities and URLs. Preserve all. No production migration authorized.

## Prior checkpoint — Hosting Recovery & Autostart

R01–R05 CLOSED_SCOPED / DEPLOYED_SCOPED. Exact prior LIVE `d62dc05b`; protected services unchanged, four owned workloads running HTTP 200, BizPage staged/stopped. All five recovery opt-ins enabled; no pending attempt. Physical reboot/crash after opt-in not certified. [Receipts](QUALITY_GATES.md#12-december--recovery-mvp-closeout).

## Cloudflare publishing — approved direction

[Roadmap](CLOUDFLARE_ROADMAP.md#12-december--source-audit-and-unified-product-direction): FAST FLOW/80-20, shared feature module, stable geometry and UX-LOCK, one coherent packet. No speculative infrastructure, migration or billing; CF-P03 was subsequently assigned separately. Separate approval for real data transfer/DNS cutover.

## Recovery R01 audit / R02 implementation order

[Recovery plan](MVP_EXECUTION_PLAN.md#hosting-recovery--autostart). Common policy, durable intent, verified process absence, bounded attempts, independent boot/crash opt-ins; no GET effects/new supervisor.

## Historical evidence index

[Full immutable 12 December handoff](https://github.com/MichalMatu/PocketHost/blob/0a16f1f7176e51b1c51ad545d85ca0cdc7ec972d/docs/HANDOFF_NEXT_CHAT.md) retains all earlier checkpoint headings, decisions and receipts. [Checkpoints](checkpoints/README.md), [quality evidence](QUALITY_GATES.md).

## Next-session prompt

Read [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [MVP](MVP_EXECUTION_PLAN.md), [UX](UX_EXECUTION_PLAN.md), [FAST FLOW](DEV_ITERATION.md), [transport](LOCAL_AGENT_TERMUX.md) and [Python plan](PYTHON_HOSTING_PLAN.md). Verify fresh main, A8 LIVE and empty queue. GitHub Connector + paired Local Agent only. No competing tasks, blind replay or unapproved data/public changes.
