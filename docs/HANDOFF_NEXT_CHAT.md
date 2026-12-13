---
status: active
owner: core
last_reviewed: 2026-12-13
purpose: Current release acceptance and immutable scoped evidence
---

# PocketHost — current handoff

## Local Agent Integration MVP — deployed scoped

**CLOSED_SCOPED / ACCEPTED — FR-01–FR-03 CLOSED / READY_FOR_FRESH_INSTALL.** Last guarded LIVE `dfcfb1eb86bfd2150f80541c2f737b27bd3e57a4`. Owner accepted simplified layout and real managed pairing; independent legacy transport preserved. Managed task v1 refused before execution for 90 s budget; v2 at 120 s executed once with `pockethost-ready`. Local/remote receipt and panel counts 2/2 matched at that checkpoint. Full binding, QA, exact receipts, Lab observations (including unresolved mobile console events) and owner decisions: [immutable handoff](https://github.com/MichalMatu/PocketHost/blob/0315bf380be128d333c6c4ffbd4606812f73531b/docs/HANDOFF_NEXT_CHAT.md).

FR-01A focused format/admin types/UI [PASS](https://github.com/MichalMatu/local-agent/commit/0ffe837d50ac29849b6c0d04c34c37417036a788); merged as `106a27c3ff9287a9681dbc6171086f5adf679512`, deployed in FR-03. FR-01B [actual lifecycle/raw console PASS](https://github.com/MichalMatu/local-agent/commit/e168ad0320044001bc51ab268ba8cbbde25d7b71): Pause, Stop, Start, Resume, byte-exact log and 48 incremental bytes; protected process identities unchanged, both agents running and intake active. First attempt failed before mutation due to diagnostic PID parser, corrected independently. See [release tracker](FINAL_RELEASE_ACCEPTANCE.md).

## FR-04 — Fresh Install / first-run corrections

**FR-04A–C CLOSED_SCOPED / ACCEPTED; FR-04D0 FIRST_RUN_CORRECTIONS.** Fresh A8 installed via standard README after base package upgrade and mirror change; owner bootstrap PASS at `63e9525c863b4948b986a01c0cee57e21bc393e6`, local and LAN browser access confirmed. SSH key-only fallback works; rotate temporary password. Old A8 identities retired. GitHub verified and fresh Agent first addressed task PASS; use new transport only. Owner proposes canonical GitHub page above Local Agent, clear setup states and installer progress; [FR-04 runbook](FRESH_INSTALL_ACCEPTANCE.md#fr-04d0--first-run-corrections-and-execution-readiness) records scope. Exact UX-LOCK exceptions, mapped A8 QA, guarded standalone update/rollback required before deployment; no old DEV updater or reinstall. Docs-only checkpoint; code pending.

## FR-03 — final release gate

885 backend PASS / 3 SKIP; 772 frontend PASS across 116 files; coverage 83.16/81.72/85.65%; native Agent, source gates, UX-LOCK 213/213, production build, single guarded deployment and [final live readback](https://github.com/MichalMatu/local-agent/blob/b9da8bce873337704401dbcf563f3c9a570279f7/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-fr03-final-readback-20261213-v1.json) PASS. Both agents independently running, protected services unchanged, HTTP 200, File Manager path guard and pairing source verified. Original failures, timeouts, test-only fixes and remaining limitations are retained in [release tracker](FINAL_RELEASE_ACCEPTANCE.md). Docs-only closeout does not change A8 LIVE.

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

Read [release tracker](FINAL_RELEASE_ACCEPTANCE.md), [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md) and [transport](LOCAL_AGENT_TERMUX.md). FR-01–FR-03 CLOSED. Do not repeat qualified QA or deploy documentation-only changes. FR-04A–C accepted; continue FR-04D0 in [Fresh Install runbook](FRESH_INSTALL_ACCEPTANCE.md) using the newly paired Agent. No old Agent tasks or old DEV updater. FR-05 remains separate. No migration, legacy cutover, new feature or public release.
