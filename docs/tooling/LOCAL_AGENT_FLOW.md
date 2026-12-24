---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: PocketHost private A8 task transport and receipt verification
---

# Local Agent Flow

Current PocketHost product executor remains paired A8. The separately approved two-service operational migration uses only exact identified S22/Pi sources and Mac private relay as needed, with independent receipts, not an alternative DEV route. [Resume here](../NEXT_STEPS.md#resume-here) bounds all work.

## Fast planner bootstrap

1. Read [root rules](../../AGENTS.md), [safety](../safety.md) and
   [current handoff](../HANDOFF_NEXT_CHAT.md). Pin `MichalMatu/PocketHost:main`
   for project contracts. The running DEV source can be private Standalone.
   Never reset it to public main or assume the two commits share a history.
2. Use GitHub Connector on private `MichalMatu/pockethost-a8-agent:agent-control`.
   Match `.agent/pockethost.json` to an accepted task/result pair and the
   selected Galaxy A8. Keep both identity values private. A missing or
   inconsistent binding blocks execution. Never use a generic A8 mailbox.
3. Inspect the addressed tasks, results and recent private checkpoints
   since the last known receipt. Match logical purpose as well as ID.
   Reconcile newer results before updating the [queue](../NEXT_STEPS.md#resume-here).

## GitHub queue and evidence

Under `.agent/hosts/<host-id>/supervisor/<installation-id>/` use
`tasks/<task-id>.json` and `task-results/<task-id>.json`.
Use a current accepted private example for the exact v1 schema. Require
`mode: "commands"`, both target IDs, explicit verified `cwd`, bounded
commands, command/idle/task timeouts, memory limit, `output_policy: "summary"`
and `resources: ["repository:pockethost"]`. Never include raw secrets.
Publish one new immutable task by non-forced fast-forward against the
reviewed control head. If the head moves, re-read before any retry.

Verify ID, binding, digest against the submitted task, terminal status,
`result.status`, each `result.commands[].exit_code`, output and the actual
postcondition. A missing receipt is pending or unknown. Never edit tasks,
claims, results or STOP, replay ambiguous effects or overlap reservations.

### Compacted receipts

If a result contains `result_oid` instead of inline `result`, fetch that
Git blob by SHA in the same private repository with GitHub Connector.
Match the full record's ID, host, installation, task digest and status
to the compact entry, then inspect the nested command exits and output.
If unavailable, look up the original published file in its path history.
An unreadable or conflicting result remains unverified. Never resubmit
the task to recover its output.

## Standard development flow

- For a new session reuse matching receipts. If a current witness is
  missing, use one bounded read-only A8 check of the clean checkout,
  process owner and served revision. A prior verification task may also
  create, change or archive a fixture. Never replay it as a status probe.
- On the paired A8 attest the clean Standalone checkout, served base and
  protected processes. Use [guarded iteration](../DEV_ITERATION.md) for
  mapped QA, exact approved source, rollback and live postconditions.
- For private Standalone changes use the verified private stage → guarded
  activation → independent served verification sequence. Pin both base
  and target. Inspect the accepted helper and current receipt before use.
  Keep private bundles and task details out of public Git. Stop dependent
  work on a guard failure. Never assume a staged revision is installed.
- Report source, QA, activation and served behavior separately. Update
  private evidence first and publish only a sanitized checkpoint.
  Documentation changes alone use Git only. For Termux runtime and
  observability see [the device guide](../LOCAL_AGENT_TERMUX.md).

## Autonomous continuation

Return to [the project workflow](../AUTONOMOUS_WORK.md). A Chat Bridge
wake resumes the conversation. It does not schedule commands on the phone.
