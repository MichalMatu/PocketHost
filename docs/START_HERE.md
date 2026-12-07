---
status: active
owner: core
last_reviewed: 2026-12-04
purpose: Short current entrypoint for stable PocketHost MVP
---

# Start here

Read [agent rules](../AGENTS.md), [current handoff](HANDOFF_NEXT_CHAT.md), [quality evidence](QUALITY_GATES.md), and [architecture](ARCHITECTURE.md). The v1.0.0 source baseline stays frozen. Sprints 1–7 are closed. CF1 scoped implementation, QA and DEV deployment are closed; the owner confirmed public HTTPS reachability. The final UX work package is accepted and closed within its recorded scope. CF3 is deployed with scoped QA and local readback; owner real-account read and save/reload acceptance passed; three CF3 follow-ups deployed and scoped QA/visual measurements passed. S8 backend latency is deployed scoped; UI awaits an explicit UX-LOCK exception. S9A audit and S9B.1–2 import/grouped copy are closed scoped; S9B.3 read-only ZIP preview is deployed scoped; S9B.4 selected-file ZIP download is deployed scoped; S9B.5 generic extraction is deferred after source review; S9C read-only dependency inventory is deployed scoped; live detail visual qualification deferred because no single owned project was verified; S10A.1 manual Node readiness history is deployed scoped; S10A.2 owned worker observations are deployed scoped; S10B notification fixture PASS (external delivery deferred); S11A fixture-only deployment intent review is next; CF2, CF4–CF5 and external operations remain deferred. See [roadmap](ROADMAP.md).

**Historical onboarding checkpoint (6 December):** G1–G5 CLOSED_SCOPED / READY_FOR_OWNER_VISUAL_ACCEPTANCE. Last verified A8 live `2a40f7f`. Real private GitHub import, npm preparation, local BizPage activation, functional synthetic record and persistence across restart PASS. Leave the owned test project running for visual review. See [current onboarding handoff](HANDOFF_NEXT_CHAT.md#github-and-application-onboarding--g1g2-closeout) for exact evidence and limits. No public exposure, actual customer data or new deferred sprint implied.

**Source baseline:** `main@d2bacd081ad0879d49a08e3c7fd97789185ad6e4` qualified G0–G2 on A8 (486/486 UI, 469 Node PASS, 1 SKIP; 76.11% line coverage). Subsequent documentation-only cleanup does not constitute a new application QA run.

**Current UX state (7 December): CLOSED_SCOPED / OWNER BROADLY ACCEPTED.** See [current handoff](HANDOFF_NEXT_CHAT.md) for the last confirmed live SHA, tooling revision, completed gates and remaining nonblocking observations. Re-read device ownership, live source SHA, PID/ticks, protected-service state and HTTP **before** any later deploy; never infer the current live version from this document. The owner requested final handoff after broad acceptance of the UX iteration. No new implementation is authorized.

**Recovery:** scoped encrypted local Node Restic backup → isolated restore and hash comparison was performed. This does not prove off-device disaster recovery. See [MVP evidence](MVP_INTEGRATION_CHECKLIST.md).

For future source changes follow [Local Agent transport](LOCAL_AGENT_TERMUX.md) and [guarded iteration](DEV_ITERATION.md). For earlier development logs see the [history index](checkpoints/README.md).
