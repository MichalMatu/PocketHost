---
status: active
owner: core
last_reviewed: 2026-12-14
purpose: Canonical current checkpoint and next bounded work
---

# PocketHost - /handoff 2026-12-14

FAST FLOW / MVP FIRST / 80-20 / SIMPLICITY FIRST. No repeated passed QA, new security layers or redesign.

## Current authoritative checkpoint

**FR-04D OPEN — panel recovered, API ON/OFF readback PASS, actual three-runtime creation and Static/Node lifecycle PASS.**

- Exact qualified A8 LIVE: `39d06839608cdf849542eabbe8a3b91bbab5fec2`. [Checkpoint deploy PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/01b4fe9bfd442aa6275175c7f7b7d9eae49f68f1): UX-LOCK 237/237, exact source, account mode, fixtures, relevant routes/API/modules and protected services verified. Checkpoint CLOSED_SCOPED. Owner confirmed panel opens and explicitly disabled login; account retained, login OFF verified via HTTP. [Bootstrap QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/e3082827b39dbff6a101f6f300a641dc0c5318b7): cold modules 6/6, actual graph 378/378; [deploy](https://github.com/MichalMatu/pockethost-a8-agent/commit/c7a295e7d82b6642eabf7c0264432c9aa6860877): DONE, UX-LOCK 236/236, protected services unchanged. Prior failed deploy rolled back; [previous handoff](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/HANDOFF_NEXT_CHAT.md).
- Live API [ON](https://github.com/MichalMatu/pockethost-a8-agent/commit/b063827a18495b9275710482b4b9f1f1fdf11e45): seven anonymous management GETs denied on local/LAN/raw. [OFF](https://github.com/MichalMatu/pockethost-a8-agent/commit/91636619821b8fc98c83d9f32eb81d6c3d8f6b41): local and LAN 14/14 HTTP 200, raw origin 7/7 HTTP 401; native Agent independent. Actual authenticated production session and real password recovery NOT_RUN; synthetic recovery PASS. No agent account mutation or credential/session handling.
- [Actual hosting receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/b64d36186c1ecebf7209c7251064142c1f016b00): initially empty inventories, three creations HTTP/API PASS. Static deployed, started, exact HTTP body, health/logs and stop PASS; Node/Python created empty. No public publish or existing-app mutation.
- Retained fixtures (only these IDs for further scoped work): Static `site-129b464a37f74ece903ff408481ae458` / FR04D QA Static (stopped, deployed); Node `node-217e192c5d49479c93258bff3733878c` / FR04D QA Node (stopped, deployed); Python `python-dddccca788494085854c45554d5ad854` / FR04D QA Python (empty). Re-attest exact name/ID/state before mutation; no recreate/delete automatically.
- Execution: private `MichalMatu/pockethost-a8-agent:agent-control`, current host/installation and task root in verified [task and receipt tree](https://github.com/MichalMatu/pockethost-a8-agent/commit/b64d36186c1ecebf7209c7251064142c1f016b00). Reuse exact pairing; no old executor/updater. Hosting task terminal DONE. Documentation CLOSED / PASS: 51 → 38 files, 653340 → 365686 bytes; [archive commit](https://github.com/MichalMatu/PocketHost/commit/72d3c0f1a56315562a50356e2f61c289a33a7caa).

- **Continuation 14 Dec — Node lifecycle PASS.** [Immutable request](https://github.com/MichalMatu/pockethost-a8-agent/commit/8adb778f6847df0895ac77b63770b4007a412da3), [terminal receipt](https://github.com/MichalMatu/pockethost-a8-agent/blob/62bb8dd24645252c38988aba17e513b66d56f79c/.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/task-results/pockethost-fr04d-live-node-lifecycle-20261214-v1.json): done/0 at 19:19:48 UTC. Exact LIVE `39d06839608cdf849542eabbe8a3b91bbab5fec2`, owned panel/PID/Agent/watchdog and unique private gateway re-attested; existing Node fixture stage, no dependencies/build required, deploy/start, exact HTTP marker, health/logs and stop PASS. Release `r-078b7ee02ad24658927ee9ec988fae7a` retained stopped. Python untouched. No new code or public publishing.

- **Owner interactive UX (14 Dec), source candidate:** Platform moves to Termux, Settings opens Network access, Terminal combines local shell and saved SSH connections in one page with one active iframe. Existing routes retained. Exact UX-LOCK exception only for workspace relocation and Settings landing. [Initial QA receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/4966c857070fa6806ae32b185d8a78ed4b458bb2) at `e88666227c3447e0f5008a2eb7ce6d0165dbde72`: admin types PASS, UX-LOCK node tests PASS, UI 25/27 PASS (Platform and single terminal included). Two stale expectations: Settings landing now Network; Search catalog intentionally present and disabled for empty query since earlier package fix (e8b35eb9), also covered by previous termux-admin QA. Reconcile assertions only; current product blobs unchanged. [V2](https://github.com/MichalMatu/pockethost-a8-agent/commit/32ce26ced7aa72f7942f6db410bafd11293fb6d0) stopped before checks on changed-test scope; [V3](https://github.com/MichalMatu/pockethost-a8-agent/commit/a3164c934eda87029f41ddfc17a499c20e839928) found stale TCP ttyd assertion in admin-preservation, UI skipped. Reconciled that assertion to the existing UNIX socket proxy with auth bypass and actual unified terminal component; no product changes. [V4](https://github.com/MichalMatu/pockethost-a8-agent/commit/418e18f84fc20281cf59e23b26ce6eeb74874219) confirmed proxy assertions but failed a literal trailing-space iframe assertion (newline in current JSX); UI skipped. Replaced with exact one iframe matching the actual source, accepting whitespace boundaries. No runtime edits. Next: changed-test-only qualification against original candidate, then guarded standalone A8 deployment. No repeat passed type/lock/Platform QA or hosting journey.

## Prior evidence

FR-01–03, FR-04A–C/D0 and source integration CLOSED_SCOPED. FR-04D1 runtime readiness DEPLOYED_SCOPED; FR-04D2 auth and optional login deployed. Earlier isolated authenticated Static/Node/Python lifecycles, terminal UNIX socket HTTP/WebSocket and synthetic recovery PASS. [Historical handoff and receipts](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/HANDOFF_NEXT_CHAT.md); [quality register](QUALITY_GATES.md). Do not repeat.

## Remaining scope / gates

1. CHECKPOINT CODE QA CLOSED_SCOPED / PASS 8/8 on [candidate](https://github.com/MichalMatu/PocketHost/commit/f3f6603eac27a77bd8319a62a86cfdbba1f7df22); [V3 receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/4ee4b04e5c32f2e401e940d04d20a00d1863f685), peak 899 MiB, focused 2 backend + 2 UI files (remaining mapped tests deferred). All three budget failures resolved, existing package API client reused, no new code files. V2 RAM-cap failure superseded. Source blobs identical when integrated into main; no repeat QA. Guarded standalone deployment PASS; no full regression or new owner-visible acceptance claimed. Next action is item 2; no further checkpoint QA.
2. Node lifecycle PASS; on existing Python QA fixture, stage owner-reviewed minimal source, prepare/provision, deploy/start, health/HTTP/logs and stop; record real receipts. No duplicate creation or unrelated QA. Actual UI flow/owner acceptance separate from API.
3. File Manager, Terminal, monitoring; bounded backup and staging restore on disposable test data. Reuse unchanged scoped evidence.
4. Quick and Named HTTPS require separate applicable disposable-target/Cloudflare approval; no old DNS/tunnel cutover. Then close FR-04D scoped and record limitations.
5. FR-04D3-PHYSICAL DEFERRED_BY_OWNER / NOT_RUN / P1 release blocker. Preserve working A8; no physical reset/reinstall. FR-05, migration, Premium, public admin and reboot separate.

Private LAN HTTP is unencrypted; login OFF grants management to reachable private clients. Re-enable in Security if desired. No public admin; same-UID hosting trusted, not sandboxed. No rollback to pre-option account reader while OFF.

## Resume

Read this handoff, [root rules](../AGENTS.md), [runbook](FRESH_INSTALL_ACCEPTANCE.md), [auth contract](PANEL_AUTH_MVP.md) and [transport](LOCAL_AGENT_TERMUX.md) as needed. Check GitHub actual task results and current LIVE, continue safe scoped work; ask only for a necessary decision. [Pre-reduction snapshot](https://github.com/MichalMatu/PocketHost/tree/c795109539a217e5233c1981b9e1d5e04e912f3e/docs).
