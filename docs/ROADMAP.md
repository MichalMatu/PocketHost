---
status: deferred-reference
owner: product
last_reviewed: 2026-12-24
purpose: Product direction and prioritized post-v1 proposals; not execution authority
---

# PocketHost — post-v1 roadmap

The MVP runs two actual services on Android. The next product direction should emphasize **AI-assisted setup and administration of a personal Android server**, not another broad feature or audit cycle. This roadmap is a proposal for the next owner decision, not an active implementation queue. [Resume here](NEXT_STEPS.md#resume-here) remains the sole execution authority; [handoff](HANDOFF_NEXT_CHAT.md) records measured state.

## Priorities

| Priority | Proposal | Acceptance / boundary |
| --- | --- | --- |
| P0 — Make the existing product understandable | Public README, license, concise installation and pairing instructions, sanitized real screenshots later | A new reader understands Android hosting, AI control, limitations and exactly how to start. No application changes. |
| P1 — One reliable first-run journey | On an explicitly approved disposable phone/Termux environment: fresh install, owner login, Local Agent pairing, one real read-only chat task, one small app deployed through the existing shared flow | Complete the missing FR-04D3 physical gate and genuine owner journey once; never reinstall the working production A8. |
| P2 — Chat-controlled administration | One shared action contract over the existing agent/host capabilities: status, plan, configure, import, stage, start/stop, diagnose, publish when approved | Reuse existing APIs, adapters, runit and Git task/result protocol. Read-only first; explicit approval for sensitive effects, exact target and scope, preflight, idempotency, durable result, no uncertain replay, independent verify. No arbitrary public shell or new control daemon. |
| P3 — Simplify from real use | Measure friction from the first-run/chat journey; remove duplicate paths, state, wording and dead code only with reference/dependency evidence | Keep existing platform primitives, shared UI and native host operations. Preserve production and established tests; mapped regression only for affected behavior. |
| P4 — Reliability for an unattended server | Controlled reboot recovery and independent off-device restore, bounded large media backup where relevant | Separate authorized disposable tests and real recovery evidence; do not treat on-device snapshots as disaster recovery. |
| P5 — Demand-driven extensions | Optional automatic GitHub deploy, larger workloads, premium owner services, Companion or other runtimes | Only prioritize validated user demand and separately scoped security/reliability. Avoid new runtimes or multiple control planes before core journey works. |

## Parked backlog (not new assignments)

- FR-04D3/FR-05: clean install, signed-in browser/remote owner flow, optional lifecycle/reboot acceptance.
- A0–A9/R1–R4 residuals: dynamic capacity and saturation, durable state/physical crash, protected path and same-UID risks, installer/dependency and transport reliability, large transfers/ZIP extraction, off-device recovery.
- Product expansion: selective additional app compatibility (PairDrop, Air Hockey and larger sources), PHP or other runtimes, Companion/Shizuku, notifications, Auto Deploy and Premium.
- User-facing UX/debt: remove duplicated operations and improve measured friction; do not rework previously accepted layouts or repeat full audits without a new reason.

See [validation follow-ups](VALIDATION_FOLLOWUPS.md), [PR2 evidence](PRODUCT_READINESS_2_AUDIT.md), [MVP acceptance](MVP_EXECUTION_PLAN.md), [Local Agent integration](LOCAL_AGENT_INTEGRATION_MVP.md) and [deferred features](DEFERRED_FEATURE_SPRINTS.md).

## Work policy

One coherent user-visible outcome at a time: use existing functionality first, then implement only an observed gap. Reuse scoped PASS for unchanged inputs. A failure, changed contract, new platform or explicit release checkpoint justifies additional targeted testing, not repeating every historical gate. Keep the existing UX-LOCK, owner authorization, private transport and runtime ownership boundaries. Existing MVP services remain protected. No code change or production rollout without a new owner-approved scope.
