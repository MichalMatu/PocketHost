---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD, never assume a handoff SHA is current.
- Last device-attested DEV runtime: `19246e718c884f3c35841973eaba56bdf5dc1e0e` (Services UX QA 6/6, 25/25 UI files, build and guarded deployment PASS; Mac 24/24 views rendered; owner visual review open).
- Hosting accepted by owner for this stage; use [visual composition standard](VISUAL_COMPOSITION_STANDARD.md) as the sole reference. Whole-product visual acceptance remains OPEN.
- Historical G0–G2 qualified source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. See [quality evidence](QUALITY_GATES.md). Frozen v1 tag is not a new deployment.

## Current slice — Services UX owner feedback

All seven requested changes deployed at `19246e7`: single Runit separators; publication and MQTT read on entry and toolbar Refresh; concise visible short diagnostics; longer collections (over four entries) collapsible; remove duplicated menu links in Services, Terminal and Static publication; Android boot exclusively in Platform. Exact owning-project links and explicit mutations preserved. No backend lifecycle/API changes.

- [QA](https://github.com/MichalMatu/local-agent/blob/a92b2bdb9f64edc1f3656e13b7d48699358dc197/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-services-ux-qa-19246e7-20261202-v3.json): 6/6 checks, 25/25 UI files in 5 batches, budgets PASS.
- [Build](https://github.com/MichalMatu/local-agent/blob/fb325c3fff5a969c8ec586f09b17d8ed3eb4a646/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-services-ux-build-19246e7-20261202-v1.json), [deployment](https://github.com/MichalMatu/local-agent/blob/7e659ef8566c67d2a9deca04e0a4a89a47c17a72/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-services-ux-deploy-19246e7-20261202-v1.json): PASS; owned panel restart verified, protected services, projects, publication and policy/token unchanged.
- [Mac after](https://github.com/MichalMatu/local-agent/blob/7988e322712d905c816ab42c23ceae8075118308/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-services-ux-after-19246e7-20261202-v1.json): OBSERVED, 24/24 views (Runit, Cloudflare, SSH, MQTT, Terminal, Static/Node overview, Static public access) at three viewports; 26 local screenshots. Zero JS/request errors, overflow, overlap, small/unlabeled controls. LAN HTTP 200 and host/sites/projects API shape OK. Static/Node summary precedes tabs in all six views. No screenshot transfer or manual pixel review.
- Previous workspace order release `5394637` had QA/build/deploy PASS and 21/21 Mac views; evidence retained in [prior handoff](https://github.com/MichalMatu/PocketHost/blob/35900413db3e7bd9e3d4458565d60815db34aaa6/docs/HANDOFF_NEXT_CHAT.md).

Owner review reopened composition: tabs first in Static and Node; action results
in originating cards; same tab style in Local Agent and Shizuku; peer card gaps
consistent, concise diagnostics. Initial source batch covers these four areas;
QA/build/deploy and owner review pending. Broader per-card feedback/duplicate-link
audit and full UX-07 regression remain open.

## Prior accepted reference and live release

Dashboard/Monitoring cards-first and deduplication technical PASS; no independent visual acceptance. Removed duplicate monitoring status and Host inventory; /host redirects to /packages. Node version and architecture moved to Packages. Hosting stays unchanged. Packages body Refresh subsequently migrated in FAST DEV.

- [QA](https://github.com/MichalMatu/local-agent/commit/b881cacfa48f2b16a3b184553c9aab4e97ea43ba) 10/10 checks, 46/46 selected UI files, budgets PASS.
- [Build](https://github.com/MichalMatu/local-agent/commit/1fa97fc0ae50c0e7805f44917e2430044088e4c8) and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/dad0591a25bcc0102f59bbd7285d59ed0ad7f971) PASS. Protected services, inventories, publication and policy/token unchanged.
- [Mac after](https://github.com/MichalMatu/local-agent/commit/63c6c288436e025b447799af84648042c293a320): 9/9 views, 15 screenshots, no JS/request errors or layout flags. Dashboard first card 72/80/80 px; Packages 140/120/120 px. Geometry is not aesthetic or interaction acceptance.

Detailed earlier Hosting, Overview, tooling and UX-06 receipts remain in [UX execution plan](UX_EXECUTION_PLAN.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md), [Test Lab](TEST_LAB.md) and [previous handoff revision](https://github.com/MichalMatu/PocketHost/blob/45ee95f3f3540a3098a244516f679adf83f9176b/docs/HANDOFF_NEXT_CHAT.md). Do not replay passed scopes solely to recreate paperwork.

## Resume discipline

Follow [agent rules](../AGENTS.md), [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). Paired A8 alone executes project QA, builds and deploys. Mac Lab only read-only scoped captures on exact live SHA; no screenshots transferred without distinct authorization. No Codex, Work, GitHub Actions, scheduler or sandbox. Never restart from the panel's own terminal. Unknown or guard failure HOLD, no automatic replay. Standing consent for non-destructive exact-SHA QA/build/guarded DEV deploy; docs-only changes alone need no device action.

S1–S4 fixed owned worker lifecycle and isolated local encrypted Restic restore (10 files) previously passed; no physical reboot or off-device disaster recovery certification. CF1 closed; preserve existing public session. S8–S12 and CF2–CF5 deferred. Historical N12 task `pockethost-a8-night-n12-dde5a04-qa-20261122-v1` UNKNOWN; do not replay. Full UX-07 regression and owner visual acceptance remain open.
