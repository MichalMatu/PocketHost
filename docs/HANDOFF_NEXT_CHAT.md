---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD and independently verify A8 live source.
- Last device-attested DEV runtime: `c8526f4809dbf4f26e5851a619ee666beaa9cdcd`; qualified UX cleanup. Monitoring metrics candidate pending QA/deploy.
- Last qualified refresh stability source: `ab012f45960ebd9894273c0ebbb67282eed2d3a0`. Use the accepted Hosting layout and [visual standard](VISUAL_COMPOSITION_STANDARD.md); whole-product visual acceptance remains OPEN.

## Current sprint — FAST DEV UX cleanup

Owner approved six areas, each deployed with guarded panel refresh. Protected services, publication, policy/token and hosted inventories remained unchanged. No new CSS.

1. Backups (`72d02c6`): removed Backup readiness and Website versions link; retained relevant Restic detection and local recovery guidance.
2. Android & Shizuku (`58738a0`): removed redundant Shell bridge card; retained authorization and warnings.
3. Dashboard (`dd19d23`): readable recent events and dates; exclude collector-started before limiting to seven; stored history unchanged.
4. Monitoring (`d05731f`): one taller sortable process inventory; raw ticks and ownership in details; removed redundant sources and disconnected event placeholder.
5. Node Hosting (`9fc7dc1`, `7ac8d2d`): automatic diagnostics in catalog, Node version in Packages and npm version here. Canonical Backups & Recovery contains Node backup operations; legacy URL redirects. Automatic GET status and authorized snapshot listing; refresh invalidates approval and selection. Feature flag, owner, one-shot approval and staging verification retained. No actual backup or restore executed.
6. Deployments (`432612e`): shared Hosting inventory hook and cards/rows, project link to exact release workspace, three newest entries visible, full history in project detail. No duplicate rollback link; independent errors and previous rows during refresh retained.

## Current qualification and remaining work

- UX cleanup exact live `c8526f4`: [QA 7/7, 34/34 mapped UI files, budgets PASS](https://github.com/MichalMatu/local-agent/commit/df7df36ffe723cd3e699e443f721e861936b31fe), [build](https://github.com/MichalMatu/local-agent/commit/88e80e5b4892da70f9bcfe4abd48e93729eb7946), [guarded deploy](https://github.com/MichalMatu/local-agent/commit/3a0552e7e8fe5908dc0aa8050a2d754d4eb5360e) PASS. [Mac composition](https://github.com/MichalMatu/local-agent/commit/9d68eaf9692b63943dd64969bdd2edc54efbf7a4): 21/21 views rendered, 29 local screenshots, no JS/request errors or overflow/tab overlap, one 16px checkbox flagged across three viewports. No screenshot transfer or owner visual acceptance. Prior QA corrections preserved in [historical handoff](https://github.com/MichalMatu/PocketHost/blob/c8526f4809dbf4f26e5851a619ee666beaa9cdcd/docs/HANDOFF_NEXT_CHAT.md).
- Monitoring follow-up: [A8 read-only clock probe](https://github.com/MichalMatu/local-agent/commit/fbf604dd891cc0bb208c2dfdc9b3041ffed58dba) confirmed Android arm64, sysconf tick rate 100 and Node uptime matched CLOCK_BOOTTIME. New optional bounded fixed-clock probe and PID/start-tick-verified sampled CPU/uptime candidate in this commit. No hardcoded tick rate, no new dependency, no lifetime ps CPU mislabeled. Shared identity helper preserves module boundaries; adapter explicitly mapped to its existing HTTP regression suite, including monitoring-only sampling. Separate exact-SHA QA/build and guarded full panel restart needed; no HMR for backend. Verify live monitoring API, nullable values and read-only geometry after deployment.
- Dashboard transition follow-up: unknown-to-available is not proof of restart; adjacent battery/storage samples can miss gradual recovery. Test targeted fixtures before changing collector semantics.
- UX-07 and owner visual acceptance remain open.

## Prior evidence

- Refresh stability `ab012f4`: [A8 QA 7/7, 24 UI files](https://github.com/MichalMatu/local-agent/commit/8cb1a8051e07bb85c43a598618fd379e5c1f04a9), [build](https://github.com/MichalMatu/local-agent/commit/cb197a5124857a88c0cc578926f81fbf9f8d11be), [deploy](https://github.com/MichalMatu/local-agent/commit/a84f0d81ae05d56fcc77c38eef03e161172ca38b), Mac E2E [9/9](https://github.com/MichalMatu/local-agent/commit/2b6877f058b187e90151b3fb9e78cf41feebbbc5) + [21/21](https://github.com/MichalMatu/local-agent/commit/717b4916ba95e8907088616e58050f20eec47e73). Zero anchor displacement; bounded replay, not visual acceptance.
- All earlier receipts, context and limitations remain in [pre-compaction handoff](https://github.com/MichalMatu/PocketHost/blob/432612eeb4c00c0642f748e748dc699a54a922c3/docs/HANDOFF_NEXT_CHAT.md), [UX plan](UX_EXECUTION_PLAN.md), [Test Lab](TEST_LAB.md) and [quality evidence](QUALITY_GATES.md).
- G0–G2 historical source `d2bacd0`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. S1–S4 owned lifecycle and isolated local encrypted Restic restore passed. No reboot/off-device recovery certification. CF1 closed; preserve existing publication. S8–S12 and CF2–CF5 deferred. Historical N12 task remains UNKNOWN; do not replay.

## Resume discipline

Follow [agent rules](../AGENTS.md), [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). Paired A8 alone runs QA/build/deploy. Mac Lab only read-only scoped captures, exact live SHA; no screenshot transfer without separate authorization. No Codex, Work, GitHub Actions, scheduler or sandbox. Unknown/guard failure HOLD, no automatic replay. Standing consent for non-destructive QA/build/guarded DEV deploy; docs-only changes alone need no device action.
