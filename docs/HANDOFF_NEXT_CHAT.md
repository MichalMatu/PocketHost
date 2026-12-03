---
status: active
owner: core
last_reviewed: 2026-12-03
purpose: Current PocketHost UX iteration and guarded deployment boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Independently verify current HEAD and device runtime before each action.
- Last qualified A8 live source: `3c8ab76bfcba0f9d7278449b83123c265e27b3ea`. [QA 15/15, 13 Node and 8 UI files, budgets PASS](https://github.com/MichalMatu/local-agent/commit/fd2150da00e813d14f809ebc912f52c6e476a77e), [build](https://github.com/MichalMatu/local-agent/commit/d55238fea88d6f188c20a47184d3ca9c176f35ba), [deploy and native metrics](https://github.com/MichalMatu/local-agent/commit/525910520196d8258d53a001b1d56b06687f9364) PASS: CPU and uptime 33/33 visible processes, verified panel identity, protected services and hosted inventory unchanged. Mac Monitoring after capture 3/3 views, no errors or layout flags; owner review remains separate.
- Prior UX cleanup live `c8526f4`: [QA 7/7, 34 UI files](https://github.com/MichalMatu/local-agent/commit/df7df36ffe723cd3e699e443f721e861936b31fe), [build](https://github.com/MichalMatu/local-agent/commit/88e80e5b4892da70f9bcfe4abd48e93729eb7946), [deploy](https://github.com/MichalMatu/local-agent/commit/3a0552e7e8fe5908dc0aa8050a2d754d4eb5360e), [Mac composition](https://github.com/MichalMatu/local-agent/commit/9d68eaf9692b63943dd64969bdd2edc54efbf7a4) 21/21 views, one existing 16px checkbox flagged in Backups. Full earlier receipts and limitations in [previous handoff](https://github.com/MichalMatu/PocketHost/blob/3c8ab76bfcba0f9d7278449b83123c265e27b3ea/docs/HANDOFF_NEXT_CHAT.md).

## New owner-approved FAST DEV iteration — 3 December

One coherent UI section per guarded deploy. No per-slice test runs; final targeted dependency-mapped QA and separate build for changed fragments. Preserve business logic, native components, existing authorization, protected services, and hosted projects. No new custom CSS. Owner requests no filler or duplicate navigation, text or badges; mandatory rules added to root AGENTS.md.

1. Monitoring: remove redundant raw ticks footer only; retain labeled CPU ticks, identity and measured values. **[Guarded deployment PASS](https://github.com/MichalMatu/local-agent/commit/f60f120ae31744512150b6d8f18587b0fdf83281); live `0576cff3c91e13cc3067db3ea84c70724495ee3b`, HTTP and protected inventories verified. QA/build deferred.**
2. Hosting: removed both Logs shortcuts from overview cards; logs remain in project tabs. **Guarded deployment PASS at `fadd1f55cd845c49511b5e375d8a1b482b6c9162`; HTTP and protected inventories unchanged. QA/build deferred.**
3. Hosting: removed entire Hosting operations card; duplicate Add project and Deployment history links. Same coherent Hosting overview slice; canonical routes retained. **Guarded deployment PASS at `fadd1f55cd845c49511b5e375d8a1b482b6c9162`; HTTP and protected inventories unchanged. QA/build deferred.**
4. Node applications: removed npm/Node/Registry summary and automatic diagnostic reads from catalog; retained explicit existing `/projects/diagnostics` workspace and access controls. Added focused regression assertions; corrected remaining Hosting overview test contract. **Guarded deployment PASS at `c9befe9d2d7346547377ac8377193e10c54b6fa7`; HTTP and protected inventories unchanged. QA/build deferred.**
5. Deployments: retired global page/menu and redundant row actions; legacy `/deployments` redirects to `/hosting`. Preserved per-project Deployments and Logs tabs, adjusted navigation/search/test-lab contracts. Read-only reference audit PASS. **Guarded deployment PASS at `a407c7ea11db09b68ed9f2f92dbbdd2ef615d14b`; HTTP and protected inventories unchanged. QA/build deferred.**
6. Runit: moved Add Service into native card header; removed duplicate description/empty-state filler; combined observed/policy labels without conflating them; verified project name primary with technical service identity retained. Ownership constraints, health warnings and actions preserved. **Guarded deployment PASS at `18abf2f02cad9ba0f425f3a6dcada0668f783371`; HTTP and protected inventories unchanged. QA/build deferred.**
7. Whole panel: removed shared SSH/Local Agent operations free-floating loading notice; cards persist during reads/errors, native inert placeholders and contextual errors; no change to reads or mutation guards. Other transient notices still need source/visual audit. **Guarded deployment PASS at `80bc083a71399b3c7a24fea095c7c0a49e34afce`; HTTP and protected inventories unchanged. QA/build deferred.**
8. Local Agent Live console: removed duplicate Raw log badge and filler caption; Copy and Jump to latest moved to responsive native card header. Reading/Paused/failure status retained as text, raw lines/timestamps and polling/control semantics unchanged. Panel-wide remaining notice/badge audit and final targeted QA pending. **Guarded deployment PASS at `ad6482e87634e810c4094cdef96efb678a31f9a1`; QA/build not yet closed.**

## Resume

- Continue next coherent slice only after exact terminal deployment receipt. Unknown/guard failure HOLD; no duplicate tasks. Record actual live SHA after each deploy, not merely queued SHA.
- Final targeted QA/build and matching read-only Mac observations; owner visual acceptance remains OPEN. Earlier Dashboard collector gradual recovery semantics remain separate; not approved in this iteration.
- Follow [agent rules](../AGENTS.md), [guarded iteration](DEV_ITERATION.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md) and [Local Agent transport](LOCAL_AGENT_TERMUX.md). A8-only QA/build/deploy; Mac only scoped read-only Test Lab, metadata only, no screenshot transfer. No Codex, Work, GitHub Actions, scheduler or sandbox.
- Historical G0–G2 at `d2bacd0`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. S1–S4 and local encrypted Restic staging restore passed; no reboot/off-device recovery certification. CF1 closed; S8–S12 and CF2–CF5 deferred. Historical N12 UNKNOWN; do not replay.

## Owner-directed follow-up — 3 December

- Retire the redundant Hosting Overview sidebar entry and rendered route; `/hosting`, `/services/hosting` and `/deployments` redirect to `/sites`. Add project, Static websites and Node.js applications remain available directly. Keep the old overview component temporarily for final dead-code and dependent-test cleanup. Fast DEV deployment only; no per-slice tests or build. Existing operational guards remain in the release mechanism. The navigation map and lab route contracts require final synchronization.
