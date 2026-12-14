---
status: active
owner: core
last_reviewed: 2026-12-14
purpose: Canonical current checkpoint and next bounded work
---

# PocketHost - /handoff 2026-12-14

FAST FLOW / MVP FIRST / 80-20 / SIMPLICITY FIRST. No repeated passed QA, new security layers or redesign.

## Current authoritative checkpoint

**FR-04D OPEN — panel recovered, API ON/OFF readback PASS, actual three-runtime creation and Static lifecycle PASS.**

- Exact qualified A8 LIVE: `e3e91cf0c5dbeaaca4cbbd2c69c297c547ec3b25`. Main includes runtime plus docs-only changes. Owner confirmed panel opens and explicitly disabled login; account retained, login OFF verified via HTTP. [Bootstrap QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/e3082827b39dbff6a101f6f300a641dc0c5318b7): cold modules 6/6, actual graph 378/378; [deploy](https://github.com/MichalMatu/pockethost-a8-agent/commit/c7a295e7d82b6642eabf7c0264432c9aa6860877): DONE, UX-LOCK 236/236, protected services unchanged. Prior failed deploy rolled back; [previous handoff](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/HANDOFF_NEXT_CHAT.md).
- Live API [ON](https://github.com/MichalMatu/pockethost-a8-agent/commit/b063827a18495b9275710482b4b9f1f1fdf11e45): seven anonymous management GETs denied on local/LAN/raw. [OFF](https://github.com/MichalMatu/pockethost-a8-agent/commit/91636619821b8fc98c83d9f32eb81d6c3d8f6b41): local and LAN 14/14 HTTP 200, raw origin 7/7 HTTP 401; native Agent independent. Actual authenticated production session and real password recovery NOT_RUN; synthetic recovery PASS. No agent account mutation or credential/session handling.
- [Actual hosting receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/b64d36186c1ecebf7209c7251064142c1f016b00): initially empty inventories, three creations HTTP/API PASS. Static deployed, started, exact HTTP body, health/logs and stop PASS; Node/Python created empty. No public publish or existing-app mutation.
- Retained fixtures (only these IDs for further scoped work): Static `site-129b464a37f74ece903ff408481ae458` / FR04D QA Static (stopped, deployed); Node `node-217e192c5d49479c93258bff3733878c` / FR04D QA Node (empty); Python `python-dddccca788494085854c45554d5ad854` / FR04D QA Python (empty). Re-attest exact name/ID/state before mutation; no recreate/delete automatically.
- Execution: private `MichalMatu/pockethost-a8-agent:agent-control`, current host/installation and task root in verified [task and receipt tree](https://github.com/MichalMatu/pockethost-a8-agent/commit/b64d36186c1ecebf7209c7251064142c1f016b00). Reuse exact pairing; no old executor/updater. Hosting task terminal DONE. Documentation CLOSED / PASS: 51 → 38 files, 653340 → 365686 bytes; [archive commit](https://github.com/MichalMatu/PocketHost/commit/72d3c0f1a56315562a50356e2f61c289a33a7caa).

## Prior evidence

FR-01–03, FR-04A–C/D0 and source integration CLOSED_SCOPED. FR-04D1 runtime readiness DEPLOYED_SCOPED; FR-04D2 auth and optional login deployed. Earlier isolated authenticated Static/Node/Python lifecycles, terminal UNIX socket HTTP/WebSocket and synthetic recovery PASS. [Historical handoff and receipts](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/HANDOFF_NEXT_CHAT.md); [quality register](QUALITY_GATES.md). Do not repeat.

## Remaining scope / gates

1. Code checkpoint: structure, boundaries and docs PASS; 3 code-budget findings (Node controller +1 line, adapter +1 byte, Package Manager +1159 bytes). [Candidate](https://github.com/MichalMatu/PocketHost/commit/f3f6603eac27a77bd8319a62a86cfdbba1f7df22) unmerged; [V2 receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/c8ad937f698131dfc29584fe3ef61b5d35991a66) stopped by command RAM limit (512 MiB, peak 535.45 MiB), no code QA PASS. [V3](https://github.com/MichalMatu/pockethost-a8-agent/commit/0fb99be53cd6e27bbe84f7e233cf72f7b0015731) queued once with 1024 MiB cap and available-RAM guard. Inspect result; if still blocked defer cosmetic cleanup, no blind replay. Do not deploy docs-only changes.
2. On existing Node/Python QA fixtures, stage owner-reviewed minimal source, prepare/provision, deploy/start, health/HTTP/logs and stop; record real receipts. No duplicate creation or unrelated QA. Actual UI flow/owner acceptance separate from API.
3. File Manager, Terminal, monitoring; bounded backup and staging restore on disposable test data. Reuse unchanged scoped evidence.
4. Quick and Named HTTPS require separate applicable disposable-target/Cloudflare approval; no old DNS/tunnel cutover. Then close FR-04D scoped and record limitations.
5. FR-04D3-PHYSICAL DEFERRED_BY_OWNER / NOT_RUN / P1 release blocker. Preserve working A8; no physical reset/reinstall. FR-05, migration, Premium, public admin and reboot separate.

Private LAN HTTP is unencrypted; login OFF grants management to reachable private clients. Re-enable in Security if desired. No public admin; same-UID hosting trusted, not sandboxed. No rollback to pre-option account reader while OFF.

## Resume

Read this handoff, [root rules](../AGENTS.md), [runbook](FRESH_INSTALL_ACCEPTANCE.md), [auth contract](PANEL_AUTH_MVP.md) and [transport](LOCAL_AGENT_TERMUX.md) as needed. Check GitHub actual task results and current LIVE, continue safe scoped work; ask only for a necessary decision. [Pre-reduction snapshot](https://github.com/MichalMatu/PocketHost/tree/c795109539a217e5233c1981b9e1d5e04e912f3e/docs).
