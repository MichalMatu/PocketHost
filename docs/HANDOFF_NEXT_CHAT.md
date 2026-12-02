---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD, never assume a handoff SHA is current.
- Last device-attested DEV runtime: `eee7bcd2cb713714086480c8bc1f555e85376a3c` (QA 7/7, 36/36 UI files, build/deploy PASS; Mac 24/24 rendered; owner visual review open).
- Hosting accepted by owner for this stage; use [visual composition standard](VISUAL_COMPOSITION_STANDARD.md) as the sole reference. Whole-product visual acceptance remains OPEN.
- Historical G0–G2 qualified source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. See [quality evidence](QUALITY_GATES.md). Frozen v1 tag is not a new deployment.

## Current slice — Workspace feedback

Deployed at `eee7bcd`: tabs before summary in Static and Node; Node runtime, source, build/dependencies and rollback feedback in originating cards; shared wrapping tabs with keyboard navigation in Agent and Shizuku; peer gaps 16/24px. Project-wide feedback preserved. Agent diagnostics embedded, redundant SSH navigation removed; Shizuku duplicate bridge card removed. No backend changes.

- [QA](https://github.com/MichalMatu/local-agent/blob/6440ae1bc791f61e708c497ab95236ff7e96595a/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-workspace-feedback-qa-eee7bcd-20261202-v2.json): PASS 7/7, 36/36 UI files in 8 batches; Node tests, budgets PASS. v1 rejected before execution (idle timeout), corrected in v2.
- [Build](https://github.com/MichalMatu/local-agent/blob/bf1bada3db401a45920122d3779b2b153d95a4fd/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-workspace-feedback-build-eee7bcd-20261202-v1.json), [deployment](https://github.com/MichalMatu/local-agent/blob/a7f39018c27e2fe0215d9c173daed2185b5feae7/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-workspace-feedback-deploy-eee7bcd-20261202-v1.json): PASS, restart and live SHA verified. Projects, sites, publication, policy/token and protected services unchanged.
- [Mac after](https://github.com/MichalMatu/local-agent/blob/370be0d5e2c35e76307cf97a26652d7d6d904af9/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-workspace-feedback-after-eee7bcd-20261202-v1.json): OBSERVED 24/24 (Static overview/files, Node overview/source/build/deployments, Agent and Shizuku default views; three viewports), 28 local screenshots. Tabs first 24/24; gap 16/24/24px. No JS/request errors, overflow, tab overlap or unlabeled controls; LAN 200, host/sites/projects API shape OK. Nine small-control observations (2 Build, 1 Deployments per viewport); source has 16px approval checkboxes with clickable 44px labels, exact flagged elements not attested. No pixel review.
- Previous Services release `19246e7`: 6/6 QA, 25/25 UI files, build/deploy PASS, 24/24 Mac views. [Prior handoff](https://github.com/MichalMatu/PocketHost/blob/6c152e108cb5ac76a6f4ee50336cc997d385266a/docs/HANDOFF_NEXT_CHAT.md).

Next: owner review, broader feedback/link/spacing audit, non-default Agent/Shizuku captures and full UX-07 regression remain open. No screenshot transfer. No replay of passed QA or deployment for docs.

## Prior accepted reference and live release

Dashboard/Monitoring cards-first and deduplication technical PASS; no independent visual acceptance. Removed duplicate monitoring status and Host inventory; /host redirects to /packages. Node version and architecture moved to Packages. Hosting stays unchanged. Packages body Refresh subsequently migrated in FAST DEV.

- [QA](https://github.com/MichalMatu/local-agent/commit/b881cacfa48f2b16a3b184553c9aab4e97ea43ba) 10/10 checks, 46/46 selected UI files, budgets PASS.
- [Build](https://github.com/MichalMatu/local-agent/commit/1fa97fc0ae50c0e7805f44917e2430044088e4c8) and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/dad0591a25bcc0102f59bbd7285d59ed0ad7f971) PASS. Protected services, inventories, publication and policy/token unchanged.
- [Mac after](https://github.com/MichalMatu/local-agent/commit/63c6c288436e025b447799af84648042c293a320): 9/9 views, 15 screenshots, no JS/request errors or layout flags. Dashboard first card 72/80/80 px; Packages 140/120/120 px. Geometry is not aesthetic or interaction acceptance.

Detailed earlier Hosting, Overview, tooling and UX-06 receipts remain in [UX execution plan](UX_EXECUTION_PLAN.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md), [Test Lab](TEST_LAB.md) and [previous handoff revision](https://github.com/MichalMatu/PocketHost/blob/45ee95f3f3540a3098a244516f679adf83f9176b/docs/HANDOFF_NEXT_CHAT.md). Do not replay passed scopes solely to recreate paperwork.

## Resume discipline

Follow [agent rules](../AGENTS.md), [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). Paired A8 alone executes project QA, builds and deploys. Mac Lab only read-only scoped captures on exact live SHA; no screenshots transferred without distinct authorization. No Codex, Work, GitHub Actions, scheduler or sandbox. Never restart from the panel's own terminal. Unknown or guard failure HOLD, no automatic replay. Standing consent for non-destructive exact-SHA QA/build/guarded DEV deploy; docs-only changes alone need no device action.

S1–S4 fixed owned worker lifecycle and isolated local encrypted Restic restore (10 files) previously passed; no physical reboot or off-device disaster recovery certification. CF1 closed; preserve existing public session. S8–S12 and CF2–CF5 deferred. Historical N12 task `pockethost-a8-night-n12-dde5a04-qa-20261122-v1` UNKNOWN; do not replay. Full UX-07 regression and owner visual acceptance remain open.
