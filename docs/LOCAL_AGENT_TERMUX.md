---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Termux runtime, observability and selected device boundary
---

# Samsung Termux Local Agent

Use the [paired execution guide](tooling/LOCAL_AGENT_FLOW.md) for all
PocketHost tasks. The [product integration](LOCAL_AGENT_INTEGRATION_MVP.md)
describes the bundled Agent. Its acceptance does not select a new executor.

## GitHub Connector: actual task transport

See [fast planner bootstrap](tooling/LOCAL_AGENT_FLOW.md#fast-planner-bootstrap)
and [mailbox contract](tooling/LOCAL_AGENT_FLOW.md#github-queue-and-evidence).
Older A8 installation records cannot identify the current mailbox.

## Execute once, receive once

Follow [standard development flow](tooling/LOCAL_AGENT_FLOW.md#standard-development-flow)
with [standing authority](safety.md) and [mapped checks](DEV_ITERATION.md).

## Performance watchdog (optional Termux release)

The Local Agent menu shows event-driven execution durations from the
**selected Samsung** private state when its installed Termux bundle supports
`observability/task-latency-v1.json`. The same existing read-only diagnostic
GET exposes a sanitized aggregate of at most 40 task samples: last duration,
median, p95 and the last 10 result statuses, plus fixed-code warnings.
The API never serves task IDs, paths, commands or the private history file.

Alerts for recent UNKNOWN/timeouts, repeated execution above five minutes,
or doubling relative to earlier samples require recorded evidence. An absent
history is **not healthy**; it is explicitly missing/uninstrumented. The menu's
existing visible-page GET interval does not create another Agent poll or
persistent watcher. Closing the page means no browser alert delivery.
It does not measure queue-to-start or Git result delivery delay. Mac Local
Agent history is on another machine and **not** claimed by this panel.
Independent dead-process detection and off-page notification remain an
uninstalled, separately qualified capability.

## Current installation selection: Galaxy A8

Use only the paired Galaxy A8. Check [last evidence](HANDOFF_NEXT_CHAT.md)
and verify the actual process, task identity and receipt before operating.
Earlier bundle versions and the separate generic Samsung transport are
historical. Never self-update the Agent. Boot recovery still requires
separate physical qualification.

## Installed boundary

Termux Agent uses its app-private runit installation and private Git checkout. Local project service endpoints such as `/api/v1/termux-admin` are **not** enrollment or Git task transport. The admin Local Agent view provides sanitized diagnostics, not a substitute for an authoritative private Git result.

Only a positively owned PocketHost DEV panel may be refreshed/restarted under its guarded runit/rollback contract. Preserve independent H2 static Hosting, IleStoi, PhotoMap, SSH, Cloudflare, Mosquitto, Local Agent and all unrelated data.
