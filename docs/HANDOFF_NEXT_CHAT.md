---
status: active
owner: core
last_reviewed: 2026-12-04
purpose: Current PocketHost capability catalog, UX-LOCK and live boundary
---

# PocketHost — current handoff

**Capability catalog, backend slice 1A: CLOSED_SCOPED. UX: ACCEPTED / CLOSED_SCOPED.**

- Last verified A8 live source: `008117dffb5e167ec4d4f35762247d09299dedce`. [Exact-source QA](https://github.com/MichalMatu/local-agent/commit/c7eaca90e2c420404bce649bd0d028ff0e9e9a33) PASS (11 checks including root/admin types and lint, mapped Node tests); [guarded deployment](https://github.com/MichalMatu/local-agent/commit/10918dc82c116bd7bd712474cce51965b4fba011) PASS. Candidate UX-LOCK PASS, exact source and owner PID/ticks, HTTP, protected services, existing Node/static projects, publication and owner credentials/policy verified. Backend-only: no new frontend, dependencies, build or visual acceptance claim.
- `GET /api/v1/termux-tools/capabilities` reports 14 fixed integration candidates, file-presence evidence only. A8 detected Node, Python, cloudflared, Restic, ttyd; nine others not detected. Package names are candidates, not verified package availability. No executable runs or installations. Legacy four-tool response unchanged. Package version/dependency correlation and per-service readiness evidence remain next scope, using existing package/service adapters; no duplicate catalog or screen.
- Subsequent read-only network API evidence: automatic gateway enabled, one private Wi-Fi interface and zero startup failures. Direct browser reachability remains separate. Live checkout has no root TypeScript dependency; run preflight and UX-LOCK via the pinned QA checkout with live working directory, not direct live script. No dependency or network changes.
- **UX-LOCK CLOSED_SCOPED:** [tooling QA PASS](https://github.com/MichalMatu/local-agent/commit/d6b5acb46dd455cec4b15fe1cc31c63d8abd127e) at `a2fbfb759fc606f72fc61b1c3f61d878e8957190`. Immutable accepted baseline `0bd20b6`; root [AGENTS](../AGENTS.md) governs feature work. Guard now present in live source; first guarded Fast Flow executed it successfully. Direct Git/HMR bypass prohibited.
- Historical accepted UX: [full closeout](https://github.com/MichalMatu/PocketHost/blob/0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7/docs/HANDOFF_NEXT_CHAT.md), previous runtime `b3e41096`, qualified Test Lab tooling `36e4739`. 54/54 scoped UI test files, exact-source admin build, 42/42 rendered route/viewport combinations and 18/18 delayed-read cases with 0px anchor displacement. Owner accepted appearance on 4 December. Screenshots remain private on Mac; no new whole-product aggregate claim. Earlier small-control flags in Backups and Project logs remain nonblocking.
- Preserve one header Refresh, route-scoped read ownership, retained previous verified data, stable cards and canonical navigation. No new UX cleanup. Vite DEV unchanged. Historical MVP/G0–G2, deferred S8–S12 / CF2–CF5 and separate real-data/public/installation approval boundaries remain unchanged.

## Next-session prompt

Resume PocketHost using GitHub Connector + paired Samsung A8 Local Agent only. Start from fresh main and actual live service state. Read [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [MVP plan](MVP_EXECUTION_PLAN.md), this handoff, [FAST DEV rules](DEV_ITERATION.md), [visual standard](VISUAL_COMPOSITION_STANDARD.md) and [transport runbook](LOCAL_AGENT_TERMUX.md).

Do not repeat passed QA or restart the panel for docs/tooling. Continue catalog slice 1B only within owner-authorized read-only scope; use the qualified QA preflight before guarded deployment. No package installation, readiness-changing action, or additional feature sprint without distinct scope. Run mandatory UX-LOCK before any feature deployment; keep native UI minimal and data-driven. No Codex, Work, GitHub Actions, sandbox or scheduler. Mac only for approved scoped read-only Test Lab when verified LAN reachability permits.

Retain the three fully merged remote branches as instructed; main only. No unrelated service, data, access policy or Local Agent lifecycle changes. Preserve historical MVP/G0–G2 evidence and deferred S8–S12 / CF2–CF5 scope. If panel stopped, verify state and restart only when owner requests it.
