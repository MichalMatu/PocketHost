---
status: active
owner: core
last_reviewed: 2026-12-12
purpose: Current CF-P02 implementation and CF-P01 acceptance boundary
---

# PocketHost — current handoff

## CF-P02 — named publication (in progress)

**IMPLEMENTATION_IN_PROGRESS / NOT QUALIFIED.** Source candidate `9b52d6f037169c37e04bb58d4c74347729bcf1fd`. Owner assigned CF-P02 only: one remotely managed dedicated A8 Named Tunnel, existing saved account, shared exact-hostname origins and Public access mode selection for Static/Node/Python. No real Cloudflare writes, public test, package install, deployment or CF-P03 work performed.

Fresh [A8 preflight](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-preflight-20261212-v1.json) PASS: clean DEV/QA, exact LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`, owned panel and protected baseline, one intentional Quick publication per runtime with identity and URL baseline recorded. Do not stop or replace any of those sessions.

[Connector capability](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-connector-capability-20261212-v2.json) PASS: cloudflared 2026.11.1 supports token-file; runit available, dedicated unit name vacant. First transport attempt failed before execution (budget); corrected attempt executed once.

Candidate source includes bounded account API extensions, durable state/serialized transactions and fixtures, reused origin transport with private Unix socket dispatcher, dedicated runit adapter, runtime HTTP wiring and shared domain UX. No QA PASS claimed. Continue with source review, formatting and focused exact-SHA QA including Quick compatibility, named transactions/HTTP/dispatcher, UI, UX-LOCK and code budgets. Guarded deployment only after qualification and matching before/after Test Lab; compare all three retained Quick identities/URLs. Real test requires separate grouped owner approval for three isolated projects and verified test subdomains, not IleStoi.pl or PhotoMap.pl. No decision required for routine coding/QA.

## CF-P01 — temporary HTTPS handoff

**CLOSED_SCOPED / ACCEPTED.** Production LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`; tooling-only QA `536bcf09b16a0cd6aac6d191744f3dd019b2e609`. [Exact receipts and limitations](QUALITY_GATES.md#12-december--cf-p01-temporary-https-parity). CF4B/C0–C1 implemented; shared Public access for Static, Node and Python, Cloudflare overview, 19/19 focused production checks, guarded A8 rollout and 27 visual observations complete. Preserve existing workloads and worker IPC. No full regression claimed.

12 December: owner confirmed that both Node.js and Python manual Public access acceptance flows worked correctly (publish, browser HTTPS and unpublish, as requested). Static has an independent automated real-HTTPS PASS, including marker match, HTTP 530 after unpublish and fixture removal. Node/Python automated receipts were not produced; the Node task write was blocked by the connector. Do not equate manual acceptance with automated measurement. Final read-only A8 inventory [receipt](https://github.com/MichalMatu/local-agent/commit/817eac5cf31f76a81bc563d8862e5639604d660c): exact LIVE and protected-service preflight PASS; all three publication inventories HTTP 200, active counts Static 1 / Node 1 / Python 1; catalog counts 2 / 1 / 2. The readback did not capture individual identities. The owner explicitly confirmed on 12 December that all three active publications are intentional and instructed that they remain active. Preserve them; do not stop, restart or remove them as part of this closeout. CF-P01 closed by explicit owner decision; CF-P02 has since been separately assigned for source implementation and guarded QA/deployment; real DNS/public mutations still require grouped explicit approval. No production migration authorized.

## Prior checkpoint — Hosting Recovery & Autostart

**R01–R05 CLOSED_SCOPED / DEPLOYED_SCOPED.** Prior exact A8 LIVE `d62dc05bacee878a6f6bc940969738b91b84fbd3`. R05B regression and test-only correction qualified, guarded deploy PASS, UX-LOCK 208 paths. Fresh 12 December readback PASS: clean DEV/QA, panel reachable, four owned workloads running HTTP 200 (IleStoi, PhotoMap, Orbit, Between); Node BizPage synthetic project remains source-staged, desired stopped. All five have boot/crash opt-ins, no pending attempt. Physical reboot/crash after opt-in not certified; no such operation authorized here. See [quality evidence](QUALITY_GATES.md#12-december--recovery-mvp-closeout).

## Cloudflare publishing — approved direction

Owner direction 12 December: Cloudflare development now requested. [Audited roadmap and unified product direction](CLOUDFLARE_ROADMAP.md#12-december--source-audit-and-unified-product-direction). CF4B temporary publication parity is deployed scoped; named A8 connector, stable domains and recovery remain separate packets. Owner approved FAST FLOW and 80/20: deliver observable end-to-end publishing for all three runtimes in coherent packets. Extend one existing feature-local Public access module/hook with thin runtime adapters; one common status/action/loading/error/refresh implementation. Fix shared causes once, preserve UX-LOCK, defer expensive low-value polish and avoid speculative infrastructure or repeated QA. After MVP, use existing Local Agents/backup tools for one-off IleStoi.pl (S22) and PhotoMap.pl (Pi Zero) migration; no generic migration feature or new database tooling. Real data transfer and DNS cutover require separate approval. Later optional premium subdomains on owner-approved domains; no billing/platform expansion in current MVP. No real DNS/public mutations or production migration authorized yet.

## Recovery R01 audit / R02 implementation order

[Recovery plan](MVP_EXECUTION_PLAN.md#hosting-recovery--autostart). Common policy, durable intent, verified process absence, bounded attempts, independent boot/crash opt-ins; no GET effects or new supervisor. Existing runit/Static runtime and UX only. R05 grouped QA and guarded rollout completed within the recorded scope.

## Python onboarding and Traffic — final scoped status, 11 December

Visual 42/42 PASS across two LIVE SHAs. [Evidence](checkpoints/2026-12-11-python-live-onboarding.md). Owner interactive acceptance separate. IleStoi OpenCV retained.

## Python data directory suggestions — 11 December

## Python guest dependency hints — 11 December

## Python HTTP hints — 11 December

## Python Traffic — 11 December

## Real Python onboarding — 11 December

## Current checkpoint — scoped audit repairs (7–9 December)

CLOSED_SCOPED. [Evidence](QUALITY_GATES.md#final-existing-code-hardening--9-december).

## Current S12 Python Hosting — 10 December, 16:20 CET

[Final release](checkpoints/2026-12-10-python-hosting-release.md); [plan](PYTHON_HOSTING_PLAN.md).

## FAST FLOW owner UX feedback — 10 December

F01–F13b closed scoped. [Onboarding](QUALITY_GATES.md#10-december-python-onboarding-release); [F13b closeout](checkpoints/2026-12-11-python-f13b-closeout.md).

## Reconstructed stabilization map (owner approved, 9 December)

### Reconstructed stabilization receipts

### Ordered continuation (new ST identifiers)

### ST-03 / ST-04 closeout — 9 December

## Final clean baseline and owner acceptance — 9 December

## Historical checkpoint — U1–U5 and Demo retirement (7 December)

## Historical checkpoint — existing-code stabilization (7 December)

## Historical evidence index

[Full previous handoff](https://github.com/MichalMatu/PocketHost/blob/907a9fd29d75b4e376a49e80f963400da86319a3/docs/HANDOFF_NEXT_CHAT.md); [older handoff](https://github.com/MichalMatu/PocketHost/blob/f55155506ed3057f275e955b420480be2afbb387/docs/HANDOFF_NEXT_CHAT.md); [checkpoints](checkpoints/README.md). Historical headings retained.

## Current owner acceptance — UX final handoff (7 December)

### Completed scoped UX and evidence

### Architecture and operational boundary

## Final checkpoint — N1–N5 CLOSED_SCOPED / READY_FOR_OWNER_ACCEPTANCE (7 December)

### GitHub and application onboarding — G1/G2 closeout

## Node persistent-data backups — DEPLOYED_SCOPED (backup S12 checkpoint; distinct from Python/PHP sprint S12)

## Historical handoff decision — after S8C UI deployment

## 5 December autonomous continuation — S11 and persistent-data review

## 5 December autonomous continuation — S10B checkpoint

## 5 December autonomous continuation — S10A checkpoint

## 5 December autonomous continuation — S9C / S10 checkpoint

## 5 December autonomous continuation — S9B.1 checkpoint

## 5 December autonomous continuation — S9A checkpoint

## 5 December autonomous continuation — S8 backend checkpoint

## 5 December continuation checkpoint — CF3

## 1D — integration readiness (CLOSED_SCOPED)

## Telemetry performance — CLOSED_SCOPED

## Cross-module MVP functional audit — CLOSED_SCOPED (read-only)

## A1 — Node interrupted-operation recovery (evaluation CLOSED_SCOPED; implementation DEFERRED)

## A3 — terminal stop completion (CLOSED_SCOPED)

## A2 — administrative queue contention (CLOSED_SCOPED; implementation DEFERRED)

## Prior scoped evidence (1A–1C and accepted UX)

## C1 — A8 resource baseline (CLOSED_SCOPED)

## Final polish — owner review baseline

## Next-session prompt

Read [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [MVP](MVP_EXECUTION_PLAN.md), [UX](UX_EXECUTION_PLAN.md), [FAST FLOW](DEV_ITERATION.md), [transport](LOCAL_AGENT_TERMUX.md) and [Python plan](PYTHON_HOSTING_PLAN.md). Verify fresh main, A8 LIVE and empty queue. GitHub Connector + paired Local Agent only. No competing tasks, blind replay or unapproved data/public changes.
