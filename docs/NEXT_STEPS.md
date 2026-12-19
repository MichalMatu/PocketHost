---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Only active execution queue for PocketHost
---

# PocketHost — Next Steps

[Workflow](AUTONOMOUS_WORK.md) · [Safety](safety.md) ·
[Last confirmed state](HANDOFF_NEXT_CHAT.md) · [Blocked work](VALIDATION_FOLLOWUPS.md#blocked-work).

## Resume here

**READY · A8 DEV debugging and owner remote access assessment.**
Reconcile any newer private A8 result first. Select the first eligible row.
A missing device witness blocks dependent changes only. Preserve existing
projects and the current private panel.

| ID | Next action | Done when |
| --- | --- | --- |
| PH-01 | Compare the latest served receipt with the paired queue, Standalone HEAD, running owner and actual served revision using scoped read-only evidence. Check for an unresolved user report or failure since that receipt. | Record the matched base and a concrete symptom, or the exact mismatch or missing witness. With no symptom, skip PH-02. |
| PH-02 | Reproduce the highest-priority confirmed defect on a disposable private fixture. Fix the smallest owning boundary and run [mapped checks](DEV_ITERATION.md) on the paired A8. | Record reproduction, exact tested source and checks. For runtime changes verify guarded activation, served behavior and unchanged protected services. Never deploy a docs-only change. |
| PH-03 | Trace owner access from outside the LAN against [panel admission](PANEL_AUTH_MVP.md), actual login mode if known, and separate [website publication](CLOUDFLARE_ROADMAP.md). Compare private owner access with public ingress. Continue the document review even if A8 is unavailable. | Record a recommended design, mode prerequisites, denied-access and recovery checks, unresolved owner choices and rollback in the panel contract. Mark any unverified device assumptions. No live exposure. |
| PH-04 | Check the remaining [FR-04D journey](FRESH_INSTALL_ACCEPTANCE.md) against prior receipts. Select one still-unverified private Files, monitoring or recovery path on synthetic data. | Record a scoped witness or a specific blocker. Feed any reproduced bug into PH-02. Keep owner-only steps separate. |

## Scope and method

Keep [MVP acceptance](MVP_EXECUTION_PLAN.md) and [roadmap](ROADMAP.md)
as references. Replace completed rows with the next authorized action.
One published revision does not prove a running deployment. Record only
sanitized outcomes here and keep private task details on the private branch.
No separate release, migration or public rollout is selected.
