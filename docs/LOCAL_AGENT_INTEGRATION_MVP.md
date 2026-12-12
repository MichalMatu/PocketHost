---
status: planned-owner-selected
owner: product
last_reviewed: 2026-12-12
purpose: Bounded Local Agent integration MVP and acceptance
---

# Local Agent Integration MVP

## Goal and architecture

One coherent development packet under FAST FLOW, MVP FIRST and 80/20. PocketHost includes and maintains the existing Termux executor as a product module; the executor remains an independent runit service. ChatGPT publishes immutable addressed tasks and reads results through the owner's private GitHub repository and existing agent-control protocol. PocketHost is public source; the private repository is task/result transport only, not a second product source repository. No migration of old task history, new broker, server, protocol, platform port, scheduler or duplicated executor. The existing external A8 Agent remains the protected development transport until an explicit, independently operated switch.

## LA-01 — reuse public source and package

Use [public Local Agent v4.20.16](https://github.com/MichalMatu/local-agent-public/releases/tag/v4.20.16), resolved commit `5575f66ecf001450b099a0b5df0577a8a0e55169`, as the reviewed import candidate, not an installed-version claim. The public Termux package.py lists the compatible Linux command/transport subset and packages termux_agent, license and per-file manifest. Import only those needed source files, relevant native tests and generic run/boot packaging primitives into one self-contained PocketHost module (proposed `modules/local-agent/`, final location follows existing structure rules). Keep Python execution; do not rewrite it in TypeScript. Preserve Apache-2.0 LICENSE, applicable notices and source provenance; audit imported files for developer/private data, hardcoded credentials and deployment-specific examples. Never import from the private task repository, its history, state or secrets. Adapt package paths and manifest to the exact PocketHost source revision, preserve upstream provenance. No Git submodule or separate source checkout needed for ordinary installation.

Retain exact host/installation routing, durable claims/results, immutable task IDs, bounded commands, resource leases, no automatic replay of uncertain execution, STOP and pause, result delivery retry without rerun, independent lifecycle and private paths. Use the existing Termux Python/Git/runit dependencies and one existing supervision model. Reuse package/preflight contracts; no new updater subsystem. Keep existing protected Agent, its independent access and SSH intact; do not run two consumers for one identity or let an Agent restart/replace itself through its own task. Stage/test the new module using isolated disposable synthetic state, not the old ledger. Any real service switch is separate owner-approved external operator work with drained queue, retained old config/bundle/ledgers and rollback. No physical reboot required for MVP.

## LA-02 — one local status model and panel

Concrete bug: control-plane-diagnostics.ts rejects inventory above 2048 entries, whereas local-agent-operations.ts counts the existing 2306 claims/results; Overview/Tasks become Unknown while Control shows counts. Consolidate the shared bounded local inventory/status reader rather than raising the cap or introducing a database/cache daemon. Support large histories efficiently (stream/scan metadata, bounded recent payload reads, avoid full-result parsing and repeated full stat scans). Preserve ownership/path and result validation; unavailable/stale is not zero or healthy. Test >2048 entries, unmatched claims, missing/corrupt state and valid recent results. Local claims, local results, unresolved work and Git publication are distinct; running process is not proof of queue health. Prefer existing Agent diagnostics/verified metadata, don't infer active command from an unresolved claim.

Reuse one feature-local status/refresh contract for Overview, Tasks & activity, Control and Diagnostics. Keep history in Tasks, controls in Control, raw console and API behavior intact. Existing monitoring and duration summaries are useful; no duplicate data/requests, no extra polling worker, no arbitrary UI styling or shared component changes. Remove hardcoded developer repo/branch labels, device identity and exact-version pause assumptions in the Agent feature; read validated installation configuration and actual supported capabilities. Keep unrelated dedicated SSH ownership separate and unchanged. Preserve current UX-LOCK; narrow feature-local edits only, explicit exception if a frozen path is necessary.

## LA-03 — simple install/pair and real task/result

MVP flow in existing Local Agent workspace: Detect installation -> choose an existing private GitHub owner/repo (owner creates it on GitHub if needed) -> verify access/prepare agent-control -> Install/Start -> copy short ChatGPT pairing instructions. One configuration surface, one explicit setup action; no wizard or extra account system. Reuse existing GitHub sign-in/credentials where permissions match; read-only project-import token is not write authorization. Owner authorizes repository-scoped Git read/write for Agent and GitHub Connector separately as needed. Verify repository is private before enabling, use a unique local host ID and installation UUID, safe private config/state outside public source and browser responses. GitHub authorized writers can execute commands as the Termux user: trusted owner-only scope, not sandboxing or public multi-tenant access. No secrets in task outputs, public Git or logs. Preserve existing local API restrictions; no public admin or SSH exposure. New transport uses fresh state and history; old repo and local history remain intact. Manual GitHub repository creation is sufficient; automatic repository creation, OAuth/App flow and advanced account management deferred.

Display actual repo, branch, identity, version, connection/test status and local agent state. Verify one harmless exact-target task from ChatGPT and authoritative published result on the new private transport; compare local receipt and verify execution once. Do not equate configuration or fixture tests with real pairing. Production Agent switch only after explicit approval and an independent external operator with rollback; if not approved, mark staged/READY_FOR_OWNER_ACCEPTANCE. Do not occupy the active development queue with competing operations or change other devices.

## Acceptance and stop rule

- Public-source module with reproducible manifest/license and no private data; existing task protocol preserved.
- One shared consistent local inventory and status model; >2048 regression PASS, accurate unknown/idle/unresolved semantics; bounded reads.
- Generic private repo setup, identity and capabilities; no developer-specific binding in new installation defaults.
- Existing Local Agent UI usable, raw console intact, focused native/host/UI QA and applicable UX-LOCK PASS.
- Guarded PocketHost A8 deployment only if needed; protected services, existing transport and publications preserved.
- Fresh isolated configured service and one actual private Git task/result after approved setup, or explicit READY_FOR_OWNER_ACCEPTANCE if external action pending.
- Record exact source/live SHAs, receipts, limitations and remaining owner action in handoff. Stop after scoped acceptance or concrete blocker; no generic migration, multi-host management, full regression, Premium or unrelated work.

CF-P04/05 remain separately deferred. Use [existing transport runbook](LOCAL_AGENT_TERMUX.md) and [FAST FLOW](DEV_ITERATION.md) for all development operations. This plan is not consent to change live Agent identity, credentials or transport.
