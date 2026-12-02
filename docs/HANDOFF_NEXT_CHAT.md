---
status: active
owner: core
last_reviewed: 2026-12-02
purpose: Current PocketHost UX resume and deploy boundary
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, main. Read fresh HEAD, never assume a handoff SHA is current.
- Last device-attested DEV runtime: `a289773b9e8aeae94505a1c9121cff3199597db1` (FAST DEV Hosting and core health dedup refresh PASS; functional QA pending).
- Hosting accepted by owner for this stage; use [visual composition standard](VISUAL_COMPOSITION_STANDARD.md) as the sole reference. Whole-product visual acceptance remains OPEN.
- Historical G0–G2 qualified source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`: 486/486 UI, 469 Node PASS / 1 SKIP, coverage 76.11%. See [quality evidence](QUALITY_GATES.md). Frozen v1 tag is not a new deployment.

## Current slice — Services and sidebar

Owner directed removal of Services Overview, including the old route (no redirect), and correction of sidebar scroll reset. Continue standardizing the remaining Services pages using Hosting as reference, without new CSS, changes to API semantics or real service operations.

- Source commits: `c2261c1` Runit/Autostart native layout and route-owned Refresh; `faebc665` removes Services landing component, route, menu entry, links and lab alias; `b0a06d8` retains sidebar scroll in per-router memory and corrects Runit lint findings. Candidate `45ee95f` adds documentation alignment.
- [A8 preflight](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-preflight-20261202-v2.json): PASS, owned live source, clean DEV/QA, reachable HTTP, protected services attested, rollback available.
- Mac before capture: Runit and Autostart 6/6 views rendered; removed landing 0/3 views (18 failed requests). Host API 200. No manual pixel review. Screenshots remain private.
- [Latest exact-source QA](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-services-sidebar-qa-45ee95f-20261202-v1.json): HOLD; format, syntax, structure, root/admin lint and Markdown PASS, docs handoff byte budget failed. Types, Node and 50 selected UI files not executed. Handoff condensed; cumulative exact-source QA/build still required. FAST DEV previews deployed under subsequent owner instruction.
- Owner update (2 December): FAST DEV by section with guarded live refresh for parallel review; full QA/build deferred. Services, System & Tools, Local Agent and Settings layout changes are deployed at `df2dc8a`. Owner reopened Services due to duplicated views and descriptions. Follow [Services responsibility consolidation](NAVIGATION_MAP.md#services-responsibility-consolidation--current-owner-feedback), Runit/Autostart unified in source, boot moved to Platform and old autostart address redirects. Runit preview PASS. Duplicate Hosting inventories removed in source; `/services/hosting` redirects to `/hosting`. Canonical project-level HTTP readiness and rollback unchanged. Redundant core-service check card also removed in source; MQTT manual protocol result retained in its own view with reason and time. Worker health now integrated with the shared Runit inventory in source; `/services/health` redirects to Runit. Recovery reconciles inventory before unlocking controls. Guarded preview pending. Next protected diagnostic navigation; retire no unique action. Final QA/build and visual acceptance open.

## Prior accepted reference and live release

Dashboard/Monitoring cards-first and deduplication technical PASS; no independent visual acceptance. Removed duplicate monitoring status and Host inventory; /host redirects to /packages. Node version and architecture moved to Packages. Hosting stays unchanged. Packages body Refresh subsequently migrated in FAST DEV.

- [QA](https://github.com/MichalMatu/local-agent/commit/b881cacfa48f2b16a3b184553c9aab4e97ea43ba) 10/10 checks, 46/46 selected UI files, budgets PASS.
- [Build](https://github.com/MichalMatu/local-agent/commit/1fa97fc0ae50c0e7805f44917e2430044088e4c8) and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/dad0591a25bcc0102f59bbd7285d59ed0ad7f971) PASS. Protected services, inventories, publication and policy/token unchanged.
- [Mac after](https://github.com/MichalMatu/local-agent/commit/63c6c288436e025b447799af84648042c293a320): 9/9 views, 15 screenshots, no JS/request errors or layout flags. Dashboard first card 72/80/80 px; Packages 140/120/120 px. Geometry is not aesthetic or interaction acceptance.

Detailed earlier Hosting, Overview, tooling and UX-06 receipts remain in [UX execution plan](UX_EXECUTION_PLAN.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md), [Test Lab](TEST_LAB.md) and [previous handoff revision](https://github.com/MichalMatu/PocketHost/blob/45ee95f3f3540a3098a244516f679adf83f9176b/docs/HANDOFF_NEXT_CHAT.md). Do not replay passed scopes solely to recreate paperwork.

## Resume discipline

Follow [agent rules](../AGENTS.md), [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). Paired A8 alone executes project QA, builds and deploys. Mac Lab only read-only scoped captures on exact live SHA; no screenshots transferred without distinct authorization. No Codex, Work, GitHub Actions, scheduler or sandbox. Never restart from the panel's own terminal. Unknown or guard failure HOLD, no automatic replay. Standing consent for non-destructive exact-SHA QA/build/guarded DEV deploy; docs-only changes alone need no device action.

S1–S4 fixed owned worker lifecycle and isolated local encrypted Restic restore (10 files) previously passed; no physical reboot or off-device disaster recovery certification. CF1 closed; preserve existing public session. S8–S12 and CF2–CF5 deferred. Historical N12 task `pockethost-a8-night-n12-dde5a04-qa-20261122-v1` UNKNOWN; do not replay. Full UX-07 regression and owner visual acceptance remain open.
