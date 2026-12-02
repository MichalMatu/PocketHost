---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD and independently verify A8 live source.
- Last device-attested DEV runtime: `432612eeb4c00c0642f748e748dc699a54a922c3` ([FAST DEV deployment PASS](https://github.com/MichalMatu/local-agent/commit/51454e4fa940d524e4856c57061753a4abcd8f38)). A source QA correction is pending; live runtime remains unchanged.
- Last qualified refresh stability source: `ab012f45960ebd9894273c0ebbb67282eed2d3a0`. Use the accepted Hosting layout and [visual standard](VISUAL_COMPOSITION_STANDARD.md); whole-product visual acceptance remains OPEN.

## Current sprint — FAST DEV UX cleanup

Owner approved six areas, each deployed with guarded panel refresh. Protected services, publication, policy/token and hosted inventories remained unchanged. No new CSS.

1. Backups (`72d02c6`): removed Backup readiness and Website versions link; retained relevant Restic detection and local recovery guidance.
2. Android & Shizuku (`58738a0`): removed redundant Shell bridge card; retained authorization and warnings.
3. Dashboard (`dd19d23`): readable recent events and dates; exclude collector-started before limiting to seven; stored history unchanged.
4. Monitoring (`d05731f`): one taller sortable process inventory; raw ticks and ownership in details; removed redundant sources and disconnected event placeholder.
5. Node Hosting (`9fc7dc1`, `7ac8d2d`): automatic diagnostics in catalog, Node version in Packages and npm version here. Canonical Backups & Recovery contains Node backup operations; legacy URL redirects. Automatic GET status and authorized snapshot listing; refresh invalidates approval and selection. Feature flag, owner, one-shot approval and staging verification retained. No actual backup or restore executed.
6. Deployments (`432612e`): shared Hosting inventory hook and cards/rows, project link to exact release workspace, three newest entries visible, full history in project detail. No duplicate rollback link; independent errors and previous rows during refresh retained.

## Remaining work

- [QA attempt](https://github.com/MichalMatu/local-agent/commit/dc1299a2b6866d3697b8b470e6647d2a99f677b4) at `432612e`: format, admin lint and Markdown PASS; docs failed on handoff 6144-byte limit. Types, Node and 34 mapped UI files skipped. Handoff compacted at `914f8f1`. [Second QA](https://github.com/MichalMatu/local-agent/commit/485a35b547d1648ef3082b6965b31c1c9e391c10): docs/format/lint/Markdown PASS; admin types failed on obsolete NodeCreateView diagnostics reference. Removed it; test harness retains explicit controller read checks, production catalog remains automatic. [Third QA](https://github.com/MichalMatu/local-agent/commit/d541bced491cf9bc406f918d2e40e36c3c870f43): 6/7 PASS including types and Node; UI first batch 36/37, legacy backups screen assertion failed. Updated redirect/card and Monitoring tests to verify the approved UI, with read-only and unavailable-state assertions retained. Repeat exact-source QA from `ab012f4` with live SHA pinned separately. Then build, guarded deployment and read-only Mac visual verification.
- Monitoring: [A8 capability probe](https://github.com/MichalMatu/local-agent/commit/fbf604dd891cc0bb208c2dfdc9b3041ffed58dba) confirmed Android arm64, sysconf tick rate 100, Node boot clock matched CLOCK_BOOTTIME, same-process counters readable, elapsed time derivable. Termux ps supports etimes/pcpu; getconf unavailable and /proc/uptime restricted. Real CPU/time metrics need verified runtime tick source and backend changes, distinct QA/build and guarded non-HMR deployment. Never label lifetime ps pcpu as live CPU. Assess shared presentation with Shizuku.
- Dashboard transition follow-up: unknown-to-available is not proof of restart; adjacent battery/storage samples can miss gradual recovery. Test targeted fixtures before changing collector semantics.
- UX-07 regression and owner visual acceptance remain open.

## Prior evidence

- Refresh stability `ab012f4`: [A8 QA 7/7, 24 UI files](https://github.com/MichalMatu/local-agent/commit/8cb1a8051e07bb85c43a598618fd379e5c1f04a9), [build](https://github.com/MichalMatu/local-agent/commit/cb197a5124857a88c0cc578926f81fbf9f8d11be), [deploy](https://github.com/MichalMatu/local-agent/commit/a84f0d81ae05d56fcc77c38eef03e161172ca38b), Mac E2E [9/9](https://github.com/MichalMatu/local-agent/commit/2b6877f058b187e90151b3fb9e78cf41feebbbc5) + [21/21](https://github.com/MichalMatu/local-agent/commit/717b4916ba95e8907088616e58050f20eec47e73). Zero anchor displacement; bounded replay, not visual acceptance.
- All earlier receipts, context and limitations remain in [pre-compaction handoff](https://github.com/MichalMatu/PocketHost/blob/432612eeb4c00c0642f748e748dc699a54a922c3/docs/HANDOFF_NEXT_CHAT.md), [UX plan](UX_EXECUTION_PLAN.md), [Test Lab](TEST_LAB.md) and [quality evidence](QUALITY_GATES.md).
- G0–G2 historical source `d2bacd0`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. S1–S4 owned lifecycle and isolated local encrypted Restic restore passed. No reboot/off-device recovery certification. CF1 closed; preserve existing publication. S8–S12 and CF2–CF5 deferred. Historical N12 task remains UNKNOWN; do not replay.

## Resume discipline

Follow [agent rules](../AGENTS.md), [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). Paired A8 alone runs QA/build/deploy. Mac Lab only read-only scoped captures, exact live SHA; no screenshot transfer without separate authorization. No Codex, Work, GitHub Actions, scheduler or sandbox. Unknown/guard failure HOLD, no automatic replay. Standing consent for non-destructive QA/build/guarded DEV deploy; docs-only changes alone need no device action.
