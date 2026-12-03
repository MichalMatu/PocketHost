---
status: stable
owner: core
last_reviewed: 2026-12-03
purpose: Exact-source UX evidence and prepared panel shutdown boundary
---

# 3 December FAST DEV UX checkpoint

- Source and last confirmed live A8 runtime: `7e5ac43b1b42610251ababe69f9e071b390b0fc2`. Guarded Hosting Overview retirement deployment PASS; panel restart, loopback HTTP and exact source readback verified. Existing projects, static sites, publication, access policy and protected services unchanged. Owner visual acceptance remains pending.
- Earlier targeted QA at `88a5f5bbacbf9b0f7e390d00e9c241115cbb5b2e`: 14/14 checks PASS, including 55 UI files in 11 batches and 5 Node test files. The documentation-only format failure and obsolete Node catalog diagnostic expectation were corrected before this PASS. The subsequent Hosting Overview retirement was not tested or built.
- Last fully qualified baseline with separate build: `3c8ab76bfcba0f9d7278449b83123c265e27b3ea`. Do not label the current DEV runtime fully qualified.
- Immutable private task/result evidence: [agent-control snapshot](https://github.com/MichalMatu/local-agent/tree/34d1aa0efdf9113af70c7cd16013aa44216b8291), results named `pockethost-a8-fast-dev-final-qa-88a5f5b-20261203-v3` and `pockethost-a8-retire-hosting-overview-fast-deploy-7e5ac43-20261203-v1`. Both terminal done, exit zero. No unmatched PocketHost task files in the selected A8 namespace at that snapshot. This is Git evidence, not a current physical drain or service inspection.
- [Prior detailed handoff](https://github.com/MichalMatu/PocketHost/blob/7e5ac43b1b42610251ababe69f9e071b390b0fc2/docs/HANDOFF_NEXT_CHAT.md) preserves the individual slice evidence and historical acceptance boundaries.

## Pending

Retire obsolete references and tests for the removed Hosting overview; legacy routes now redirect to `/sites`. The unmounted old overview component is intentionally retained until reference cleanup. Synchronize navigation map and lab route contracts. The 21 loading candidates and seven badge-heavy components from the earlier audit are review candidates, not 28 confirmed defects. Final narrow QA/build and matching visual review are still open. No new feature or security scope.

## Prepared shutdown

Shutdown is **not executed**. The requested preparation preserves the running panel until the owner requests the actual stop. When requested, use only the selected A8 Local Agent. Verify fresh exact live ownership, runit identity, stopped public publication and no competing PocketHost task. Stop only the verified `pockethost-panel` service with its native runit down operation; leave the independently managed Local Agent, SSH, watcher and hosted workloads untouched. Verify the panel is down and its HTTP listener is no longer serving; preserve ownership markers, data, checkout, service definitions, boot policy and all task receipts. This is a temporary runtime stop, not an uninstall or boot-policy change. If a guard fails, report HOLD. Reopening requires a fresh same-host ownership check and the native runit up operation; never infer running status from a Git SHA.
