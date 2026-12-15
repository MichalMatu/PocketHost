---
status: active
owner: core
last_reviewed: 2026-12-15
purpose: Canonical current checkpoint and next bounded work
---

# PocketHost - /handoff 2026-12-15

MVP FIRST / FAST FLOW / 80-20 / SIMPLICITY FIRST. No migrations, repeat passed journeys, extra security layers or redesign.

## Current authoritative checkpoint

**A8 LIVE `36c76b208c4f921207fcacfd1b051f74ea7bdde0` — management/Termux sprint DEPLOYED_SCOPED; Runit owner visual ACCEPTED (15 December). Final /closeup CLOSED_SCOPED (source qualification and unchanged LIVE readback). FR-04D remains OPEN independently.**

- Current runtime [guarded deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/104de206bf9fa178d2b38047583f0395896dbc79), done/0 14:28:27 UTC, UX-LOCK 253/253, ownership, account mode, hosting and protected services unchanged. [Runit exact-head QA V2](https://github.com/MichalMatu/pockethost-a8-agent/commit/2ec9868194dd2eb6a670b91014f37ba63daea7a6): admin types and seven focused UI files PASS. V1 disclosure guard HOLD resolved by preserving existing markup, no lock change. Owner screenshot confirms one clean table, nine services (four running, five stopped) at observation time; owner requested final QA/docs/closeup. Do not infer subsequent current state from screenshot.
- Management: Services opens Cloudflare, SSH, MQTT. SSH dedicated owned 8023, separate foreign 8022 untouched; key CRUD and actual lifecycle/autostart PASS, owner accepted. MQTT local broker lifecycle and isolated roundtrip PASS, compact Explorer owner accepted, explicit external private IPv4/port supported; external actual test NOT_RUN. Last deploy broker stopped/autostart disabled; SSH 8023 running/enabled. Reobserve current policy, never reconcile automatically.
- Termux: Packages / Files / Terminal / Backups / Platform / Runit / Processes; one flat workspace menu. Local shell and saved SSH connections share Terminal. Runit diagnostic inventory: Service, Status, Autostart, Module; no Add Service in MVP, preserve existing workers, warnings and canonical owner links. Processes read-only. Retain legacy route redirects and protected ownership boundaries. Owner-approved UX rules in [AGENTS](../AGENTS.md).
- All detailed iteration outcomes, actual SSH/MQTT receipts, Cloudflare and Diagnostics deferred regression, route fixes, prior QA/rollbacks and earlier FR-04D evidence: [immutable pre-closeup handoff](https://github.com/MichalMatu/PocketHost/blob/04d9169e980fb1b37e68736e1eebe33284cd6ecb/docs/HANDOFF_NEXT_CHAT.md). Use exact receipts, not replay. Quality summary: [QUALITY_GATES](QUALITY_GATES.md). No new public admin, package install, broker traffic, service lifecycle or owner-account mutations.
- Final /closeup source QA on registered isolated A8: static/source 10/10 and UX-LOCK 253/253 at `72ed863326e27f8b3cb34f0799d76a92afc1487d`; backend 953 PASS / 3 SKIP, coverage 82.38/82.38/84.49%; frontend 122/122 files, 807/807 tests; final candidate `244ed527df464fb5a41395da39befcf672147c14`, changed-test lint and production build PASS. [Full receipts and limitations](QUALITY_GATES.md#15-december--management-and-termux-closeout). Candidate is qualified, NOT deployed: main includes scoped source hardening/formatting and test corrections after LIVE. No restart or new runtime rollout during closeout.
- [Final LIVE readback](https://github.com/MichalMatu/pockethost-a8-agent/commit/cd3cfbfb2f35dc76e591917e0e979fa086905dca) PASS: 20/20 HTTP routes, 8/8 management reads, raw-origin 401, gateway verified, all three retained fixtures present, four of nine services running, SSH running, MQTT and Cloudflare stopped. Owned process identities unchanged during check; owner login OFF. This is read-only attestation of the existing deployment, not browser/physical or new deployment certification.

## Prior evidence

FR-01–03 CLOSED_SCOPED; FR-04A–C/D0 and source integration CLOSED_SCOPED. FR-04D1 runtime readiness and FR-04D2 auth deployed. Login OFF owner selected, account retained; live ON denial/OFF 14/14 private reads, raw denial 7/7. Actual authenticated production session and real password recovery NOT_RUN; synthetic recovery PASS. Three runtime fixtures created, Static and Node actual lifecycle PASS. [Full FR-04D evidence and immutable receipts](https://github.com/MichalMatu/PocketHost/blob/04d9169e980fb1b37e68736e1eebe33284cd6ecb/docs/HANDOFF_NEXT_CHAT.md). Earlier isolated Python, terminal WebSocket and recovery PASS only within their recorded scopes.

Retained fixtures: Static `site-129b464a37f74ece903ff408481ae458` / FR04D QA Static (stopped, deployed); Node `node-217e192c5d49479c93258bff3733878c` / FR04D QA Node (stopped, deployed; release `r-078b7ee02ad24658927ee9ec988fae7a`); Python `python-dddccca788494085854c45554d5ad854` / FR04D QA Python (empty). Re-attest exact name/ID/state before any mutation; do not recreate or delete automatically.

## Current owner UX packet — HLC (15 December)

Owner screenshots identify inconsistent Archive/Delete across Static, Node and Python, and requested review of versioning and central Backups. Owner accepted the expanded [Hosting Lifecycle & Storage Management](HOSTING_LIFECYCLE_STORAGE.md) direction. HLC-00 architecture contract recorded; HLC-01 next, implementation NOT_STARTED. Do not reopen the finished closeout. Use existing shared components, stable geometry, one canonical navigation/refresh/loading pattern, minimal copy, and exact narrow UX-LOCK exceptions only where needed for the requested changes. Group coherent changes rather than micro-updates. No new framework, redesign, speculative backend or extra flows.

- **Do not rerun /closeup.** Reuse immutable [quality receipts](QUALITY_GATES.md#15-december--management-and-termux-closeout): 10/10 source gates, UX-LOCK 253/253, backend 953 PASS / 3 SKIP, frontend 122/122 files and 807/807 tests, production build and final read-only LIVE PASS. Do not repeat full regression, coverage, unchanged journeys, or previous test-only fixes merely because the chat changed. Run only mandatory changed-source guards, exact impacted tests and relevant visual checks for new changes. Full release regression only at an explicitly requested later checkpoint.
- Resolve current main, read-only re-attest LIVE and queue before acting; prior closeout is evidence, not current process state. The qualified candidate `244ed527df464fb5a41395da39befcf672147c14` includes post-LIVE source changes; LIVE was `36c76b208c4f921207fcacfd1b051f74ea7bdde0`. Reconcile the complete LIVE-to-candidate delta before a guarded rollout. Prefer one coherent rollout with the new UX corrections if safely compatible; otherwise isolate the necessary release decision. Never mark source QA as deployment.
- HLC is the current bounded packet; use standing scoped authority and FAST FLOW, not routine approval loops. Before runtime execution independently attest current LIVE/queue and exact source; docs-only checkpoint needs no A8 task. FR-04D, physical qualification, FR-05, remote admin, migration and Premium remain independent.
- Proposed sequencing and lower-priority backlog: [roadmap](ROADMAP.md#next-owner-ux-packet-and-remaining-mvp-work). Keep the existing feature scope and defer low-value polish.

## Remaining scope / gates

1. **Next: HLC-01 scoped project lifecycle implementation.** Management/Termux /closeup remains CLOSED_SCOPED; reuse the receipts, no routine replay. A rollout of qualified post-LIVE source was not performed during closeout. See the next-chat packet above.
2. FR-04D independently OPEN: resume Python actual lifecycle on existing fixture only when explicitly resumed; then File Manager, Terminal, monitoring, bounded backup/restore. Do not replay Static/Node or previously accepted tests.
3. Quick/Named HTTPS require separate applicable disposable-target/Cloudflare scope; no old DNS/tunnel cutover. External GrowClip MQTT test deferred; explicit endpoint required. No real device commands.
4. FR-04D3-PHYSICAL DEFERRED_BY_OWNER / NOT_RUN / P1 release blocker; preserve working A8, no reset/reinstall. FR-05, migration, Premium, public admin, reboot separate. Actual managed SSH key authentication and physical boot remain NOT_RUN.

Private LAN HTTP is unencrypted; login OFF grants management to reachable private clients. Re-enable in Security if desired. No public admin; same-UID hosting trusted, not sandboxed. No rollback to pre-option account reader while OFF.

## Resume

Read this handoff, [root rules](../AGENTS.md), [runbook](FRESH_INSTALL_ACCEPTANCE.md), [auth contract](PANEL_AUTH_MVP.md), [transport](LOCAL_AGENT_TERMUX.md) as needed. Use current paired A8 private `MichalMatu/pockethost-a8-agent:agent-control` and exact task pairing from [latest receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/104de206bf9fa178d2b38047583f0395896dbc79). Re-attest current Git and LIVE; do not use old executor. Stop the current conversation's Chat Bridge after final scoped closeout; do not stop the protected A8 Local Agent. If the bridge control is unavailable, the owner must stop it in the bridge UI. Historical detail is in the immutable pre-closeup handoff above.
