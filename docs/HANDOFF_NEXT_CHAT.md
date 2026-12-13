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

**FR-04A–C CLOSED_SCOPED / ACCEPTED; FR-04D0 CLOSED_SCOPED / OWNER_UI_EVIDENCE_PASS.** A8 standalone LIVE `02f623e5812fbbfff1d57f983ff8abe33bb6cf8d` independently verified: [readback](https://github.com/MichalMatu/pockethost-a8-agent/commit/da6bb5e768bd2ff6c1d5e3bb9203de687bf0be54), terminal done/exit 0, clean source, matching owned process and markers, panel/watch/native Agent running, loopback /shizuku, /github and /local-agent HTTP 200. Focused types/Node/UI [PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/242031e595bb1724511e858431eba083c0cd552d) on `4b4e4eb` (only formatter delta to LIVE); final formatting and immutable UX-LOCK 215 paths [PASS in command output](https://github.com/MichalMatu/pockethost-a8-agent/commit/1d921c04a69b9d7ab7ef7a479995799f3f65d4b8), outer UNKNOWN reconciled by [read-only readiness](https://github.com/MichalMatu/pockethost-a8-agent/commit/62474c245ff062502817b7e3363c2da23896204d). Isolated exact-source forward/rollback [PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/218b17d0e811e5094710d5e0df7d731209f8c1ec); live rollback not exercised. Guarded [deployment](https://github.com/MichalMatu/pockethost-a8-agent/commit/6fa5a3f1b9381184fd0d6d29db2f46d4889099e4) command exit 0, outer UNKNOWN (Android suspension), resolved for live state by terminal readback; protected service identities unchanged in deployment output. Latest terminal readback reported LAN marker configured false, but owner screenshots at 20:51–20:52 local time independently demonstrate actual LAN browser access, the canonical GitHub menu immediately above Local Agent, clean LIVE SHA, preserved account and running Agent 4.20.16 with last result done. Owner clicked Test connection; screenshot confirms verified account and 26 accessible repositories. Scoped UI acceptance based on owner-provided evidence, not a second fresh install. No reinstallation, migration, old DEV updater, credential changes or repeated QA. Fresh installer improvements qualified by focused tests, not a second physical fresh installation. FR-04D product journey next: inspect Dashboard, then synthetic Static example; [runbook](FRESH_INSTALL_ACCEPTANCE.md). Rotate previously exposed credential and temporary SSH password per existing runbook. Documentation-only checkpoint does not change LIVE.

## FR-04D1 — Fresh hosting readiness and UX correction audit

**OPEN / UX_SOURCE_QA_PASS; FR-04D user journey paused at Dashboard/hosting readiness.** Owner screenshots on 13 Dec show Node owner token + disabled hosting, Python disabled error outside catalog card, uneven Dashboard metric grids on desktop/mobile and optional Battery/DNS cards appearing later, transient collector stale then current, Shizuku status HTTP 503 on Dashboard and missing optional GTM ID console notices. FR-04D0 remains closed. Code review at LIVE `02f623e5812fbbfff1d57f983ff8abe33bb6cf8d`: `ops/termux/panel-service.sh` defaults Node to protected/disabled without valid owner token or explicit trusted-LAN policy; Python requires selected container profile; NodeAccessView emits disabled status outside card and PythonProjectsPage renders page-level alert; SystemPage has two fixed grids, SummaryCard hides null metrics; system-data polls three sources jointly every 15s, history separately, system-view-data applies freshness gates. No evidence yet that Android Companion is installed/authorized or that 503 is unexpected under current capabilities. Scope: audit existing safe activation paths and fresh-install readiness, unify in-card feedback across affected screens using shared existing primitives, adaptive Dashboard layout/independent reads and truthful freshness, investigate optional bridge status contract and GTM logging. Preserve immutable UX-LOCK; shared/frozen edits require exact scoped exception if needed. No blanket weakening of auth, credential access, automatic trusted-LAN or public exposure, unrelated redesign, reinstall, migration or redundant QA. [Read-only A8 audit task](https://github.com/MichalMatu/pockethost-a8-agent/commit/d59008c151a3f5afce175b2e41e8cdd372799093) queued; result pending. Next: review audit and propose smallest coherent changes, flag security-policy choice only if necessary. No runtime changes.

**Owner decision (13 Dec):** Android Companion and Shizuku are deferred as a separate future scope. Basic Termux panel must work without them. Display only available truthful metrics, adapt card layout to actual availability and viewport, avoid repetitive calls to a known unavailable optional source using existing capability/state contracts, retain genuine error diagnostics and recovery. No Companion/Shizuku installation, authorization, feature expansion or new Android integration in FR-04D1. Investigate existing status contract only as needed for graceful degradation. Continue Node/Python readiness, in-card feedback, responsive layout and independent loading. Missing optional GTM remains normal.

**13 Dec checkpoint — scoped UX source QA PASS, not deployed.** [Audit reconciliation](https://github.com/MichalMatu/pockethost-a8-agent/commit/24802b51f679210d870e6764862ab88dc9702cde) confirmed missing PRoot packages and absent runtime selections. First presentation changes at `65d228758f3835bbe8503b23b3c53fd0f3223985`: format/lint/typecheck/UX-LOCK 216 PASS, 49/50 UI tests PASS; remaining failure was a card assertion against the workflow harness, not the actual route. Test-only successor `241d7c82fda3f700352952f81fcac887c65186ee` passed two targeted Node regressions ([receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/59735fe86a0a5007ab6645e78694c456cef34bb9)), for 51 distinct targeted passes across both receipts. Repeated exit 126 UNKNOWNs were reconciled without live mutations; owner confirmed foreground Termux, SSH reachable, and prior month-long operation before reinstall. README [Android power settings](../README.md#prepare-android-for-reliable-background-hosting) updated at `614668f`; screen-off stability still unverified. Dashboard independent rendering, 60s optional Companion retry and 60s history refresh passed focused format/lint/types/UI and UX-LOCK 217 at `78748f1027b8aaf77cf51adad38b6037d9f16175` ([receipt](https://github.com/MichalMatu/pockethost-a8-agent/commit/f19020d0af033242dff09ae22ea239184cde2d9c)). Both qualified blobs copied byte-identically onto main at `949b2a7b9ddd12e7146b9a04f2bd879015014bfa`, retaining README. QA isolated checkout is at `78748f1`; LIVE remains previously attested `02f623e`, not rechecked by these UI tests. No runtime or dependency changes. Remaining: scoped host runtime readiness (read-only exact APT simulation before any new host install, explicit owner-selected existing trusted-LAN policy before activation), visual responsive acceptance, optional GTM logging boundary (frozen utility, no unapproved exception), guarded deployment and synthetic owner journey. No Companion/Shizuku work, real migration or redundant passed QA.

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

Read [release tracker](FINAL_RELEASE_ACCEPTANCE.md), [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md) and [transport](LOCAL_AGENT_TERMUX.md). FR-01–FR-03 CLOSED. Do not repeat qualified QA or deploy documentation-only changes. FR-04A–C accepted; FR-04D0 closed on owner UI evidence; FR-04D paused on fresh hosting/UX observations. Continue FR-04D1 from UX_SOURCE_QA_PASS; finish runtime readiness, guarded deployment and visual acceptance before synthetic hosting journey. Continue per [Fresh Install runbook](FRESH_INSTALL_ACCEPTANCE.md) using the newly paired Agent. No old Agent tasks or old DEV updater. FR-05 remains separate. No migration, legacy cutover, new feature or public release.
