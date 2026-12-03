---
status: active
owner: core
last_reviewed: 2026-12-03
purpose: Current PocketHost UX state and prepared session transition
---

# PocketHost — current handoff

- Repository: `MichalMatu/PocketHost`, `main`. Re-read actual HEAD on resume; documentation commits do not change the live runtime.
- Last confirmed A8 live source: `7e5ac43b1b42610251ababe69f9e071b390b0fc2`. Guarded deployment PASS, runtime healthy at readback. Hosting menu now contains Add project, Static websites and Node.js applications; legacy overview routes redirect to Static websites.
- Last targeted QA: `88a5f5bbacbf9b0f7e390d00e9c241115cbb5b2e`, 14/14 checks PASS (55 UI files, 5 Node files). Newer Hosting navigation change is unqualified FAST DEV; final build and owner visual acceptance remain open.
- No unmatched PocketHost tasks at the recorded Git snapshot. No current physical drain asserted. Server shutdown requested for preparation only; **not stopped**.
- Exact evidence and shutdown boundary: [3 December checkpoint](checkpoints/2026-12-03-fast-dev-ux-handoff.md). [Previous detailed handoff](https://github.com/MichalMatu/PocketHost/blob/7e5ac43b1b42610251ababe69f9e071b390b0fc2/docs/HANDOFF_NEXT_CHAT.md) preserves earlier results.

## Next-session prompt

Resume PocketHost using GitHub Connector + the paired Samsung A8 Local Agent only. Start from fresh main and actual live service state. Read root [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [MVP plan](MVP_EXECUTION_PLAN.md), this handoff, the [checkpoint](checkpoints/2026-12-03-fast-dev-ux-handoff.md), [FAST DEV rules](DEV_ITERATION.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md) and [transport runbook](LOCAL_AGENT_TERMUX.md). Do not repeat verified tests just to resume.

Owner directs small UX changes one at a time: code then guarded refresh, no per-slice tests or build. Preserve minimal native components and existing functionality. Confirm each actual deployment before claiming success. Complete final reference cleanup, dependency-mapped QA, separate build and visual acceptance only at the final checkpoint. Keep the prior QA receipt distinct from the latest unqualified runtime. Do not start a new feature or security sprint. No Codex, Work, GitHub Actions, sandbox or scheduler. Mac only for approved scoped read-only Test Lab.

If the panel has been stopped, verify that state and restart only when the owner requests it. No unrelated service, data, access policy or Local Agent lifecycle changes. Preserve historical G0–G2 evidence and deferred S8–S12 / CF2–CF5 scope.
