---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Standing authority and limits for PocketHost development
---

# PocketHost development safety and standing authorization

Apply [root rules](../AGENTS.md) and later operator limits. This guide
adds no authority. The [paired A8](tooling/LOCAL_AGENT_FLOW.md) is the
only project executor. Never transfer another project's bench permissions.

## Pre-authorized on the identified DEV bench

- Continue scoped MVP debugging, fixes, documentation, necessary bounded
  non-destructive checks and guarded DEV panel deployments without repeat
  approval. Use disposable synthetic fixtures and preserve UX-LOCK.
- For documentation changes, publish only the documentation. Do not start
  QA, a build, restart or deployment. The Mac Test Lab has only its
  [documented observation scope](TEST_LAB.md). Keep the separate FR-04
  exception within its [runbook](FRESH_INSTALL_ACCEPTANCE.md).

## Verify scope without asking by default

Verify identity, exact clean source, pending results, live process ownership,
rollback eligibility and protected services as applicable. Preserve tunnels,
active hosted workloads, unrelated services and user data. Check actual
served source and behavior after a guarded change. On an uncertain effect
hold dependent writes, reconcile read-only and continue independent work.

## Exclusions

- Never reset, reboot or reinstall the device under routine consent. Do not
  adopt external services, change SSH, upgrade the Agent or transfer backups.
- Keep owner credentials, sessions, private keys, installation IDs and raw
  receipts out of public Git and chat. Account changes belong to the owner.
- Evaluate owner access from outside the LAN without changing live exposure.
  [Hosted-site publication](CLOUDFLARE_ROADMAP.md) excludes the management
  panel. Do not publish admin routes, alter DNS, tunnels, ports or firewall
  rules or treat private development mode as Internet admission. See
  [blocked work](VALIDATION_FOLLOWUPS.md#blocked-work).
