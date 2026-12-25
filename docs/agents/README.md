---
status: active
owner: core
last_reviewed: 2026-12-25
purpose: Agent work modes and per-agent instructions
---

# Agent work modes

PocketHost is a universal product. Code, docs and defaults must not be tied to
any specific owner device, phone model, repository, account or network.
Device-specific facts belong in private receipts and local configuration, never
in product code or public defaults. Commercial readiness means a new owner on
a clean device reaches Local Agent control through the documented flow alone.

Shared rules for every agent: root [AGENTS.md](../../AGENTS.md),
[safety](../safety.md), [NEXT_STEPS](../NEXT_STEPS.md#resume-here) as the only
work queue, UX-LOCK, one writer per resource, exact SHA, verified readback,
no blind replay of unknown execution.

Modes:
- [Dot / Chat Bridge](dot.md) — autonomous two-agent flow, unchanged.
- [Muse](muse.md) — owner-guided interactive work through the paired device agent.
- [Sonnet](sonnet.md) — independent audit and cross-check mode.

Only one mode writes at a time. Switching modes requires the previous writer
stopped and the queue reconciled.
