---
status: active
owner: core
last_reviewed: 2026-12-15
purpose: Canonical current checkpoint and next bounded work
---

# PocketHost - /handoff 2026-12-15

MVP FIRST / FAST FLOW / 80-20 / SIMPLICITY FIRST. No migrations, repeat passed journeys, extra security layers or redesign.

## Current authoritative checkpoint

**HLC-01 DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE. A8 LIVE `7e50dfdcfbf58fe0a0e938683ae9c1b6f6458f1e`.**

- Owner accepted [Hosting Lifecycle & Storage Management](HOSTING_LIFECYCLE_STORAGE.md); HLC-00 contract recorded. HLC-01 implements shared Archive/Delete for Static/Node/Python, explicit named revision-bound deletion, stopped restore, central Archived projects in Backups & Recovery. Full evidence and limitations in the HLC checkpoint. HLC-02 not started.
- Last functional source `1ff9aafe8a16670afb9ef5e926a453801e3420b2`: [dependency-link QA PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/e660c160fe7064304035edc2845ff5646a9b9e52). [archived UX PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/4ee4838d9b907a1a200001c11c905b53f921aa00); [read-only A8 audit](https://github.com/MichalMatu/pockethost-a8-agent/commit/120d6276094a6e947329670a0d428546ba3aa9a6). Three small active fixtures, no archives; real large dependency inventories and owner visual acceptance NOT_RUN. No owner project mutations.
- Final [Quality V2 PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/cbb5bfd79561632c63c949c1cc3c6a2cc24c2546), [rollout preflight PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/b7bcfb16b797ad18fb737a36cb5837c4ae289580) and [guarded deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/df2904a3722d0a8fcdc8c22d9b5fea3c240531e2). UX-LOCK 264 paths; three archive inventories on local/LAN, protected services and fixtures unchanged. Next: owner visual acceptance of Project management and Backups & Recovery; HLC-02 not started. No repeat QA or extra runtime mutation.
- Prior management/Termux /closeup CLOSED_SCOPED. [Guarded deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/104de206bf9fa178d2b38047583f0395896dbc79), Runit owner visual accepted; SSH owned 8023, foreign 8022 untouched; MQTT loopback PASS, actual external NOT_RUN. Cloudflare/MQTT stopped at last readback, SSH running. Reobserve, do not reconcile automatically.
- Prior final qualified source `244ed527df464fb5a41395da39befcf672147c14` included in current HLC rollout; [quality receipts](QUALITY_GATES.md#15-december--management-and-termux-closeout): 10/10 source, UX-LOCK 253/253, backend 953 PASS / 3 SKIP, coverage 82.38/82.38/84.49%, frontend 122/122 files, 807/807 tests, production build PASS. Reuse, do not reopen /closeup. [Final LIVE readback](https://github.com/MichalMatu/pockethost-a8-agent/commit/cd3cfbfb2f35dc76e591917e0e979fa086905dca): 20/20 HTTP routes, 8/8 management reads, raw-origin 401, all three fixtures present; protected identities unchanged, login OFF.
- Previous detailed handoff: [pre-HLC checkpoint](https://github.com/MichalMatu/PocketHost/blob/1ff9aafe8a16670afb9ef5e926a453801e3420b2/docs/HANDOFF_NEXT_CHAT.md); [pre-closeup evidence](https://github.com/MichalMatu/PocketHost/blob/04d9169e980fb1b37e68736e1eebe33284cd6ecb/docs/HANDOFF_NEXT_CHAT.md).

## Retained fixtures and independent gates

FR-01–03 CLOSED_SCOPED; FR-04A–C/D0 and source integration CLOSED_SCOPED. FR-04D1 runtime readiness and FR-04D2 auth deployed. Actual authenticated production session and real password recovery NOT_RUN. Login OFF owner selected, account retained. Static and Node actual lifecycle PASS; Python actual lifecycle still OPEN independently.

- Static `site-129b464a37f74ece903ff408481ae458` / FR04D QA Static (stopped, deployed).
- Node `node-217e192c5d49479c93258bff3733878c` / FR04D QA Node (stopped, deployed release `r-078b7ee02ad24658927ee9ec988fae7a`).
- Python `python-dddccca788494085854c45554d5ad854` / FR04D QA Python (empty).

Re-attest exact name/ID/state before any mutation; do not recreate or delete automatically. FR-04D resumes only when explicitly requested; then Python actual lifecycle, File Manager, Terminal, monitoring, bounded backup/restore. FR-04D3 physical DEFERRED_BY_OWNER / NOT_RUN / P1 release blocker. FR-05, migration, Premium, remote admin, physical reboot/install and external backup separate. No WAN/DNS changes or old tunnel cutover. Private LAN HTTP unencrypted; login OFF grants management to reachable private clients. No public admin; same-UID hosting trusted, not sandboxed. No rollback to pre-option account reader while OFF.

## Resume

Read [root rules](../AGENTS.md), [HLC checkpoint](HOSTING_LIFECYCLE_STORAGE.md), [roadmap](ROADMAP.md), [quality gates](QUALITY_GATES.md), [runbook](FRESH_INSTALL_ACCEPTANCE.md), [auth contract](PANEL_AUTH_MVP.md), [transport](LOCAL_AGENT_TERMUX.md) as needed. Resolve exact main, re-attest LIVE and queue. Current paired A8 private `MichalMatu/pockethost-a8-agent:agent-control` binding from latest receipt above; no old executor. Standalone rollout only, preserve protected services, use existing shared UX and immutable UX-LOCK. Standing scoped authority applies; no routine approvals. Stop current conversation Chat Bridge after final scoped closeout, not protected A8 Local Agent. If bridge control unavailable, owner stops it in bridge UI.
