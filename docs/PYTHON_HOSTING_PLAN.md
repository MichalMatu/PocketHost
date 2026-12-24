---
status: reference
owner: core
last_reviewed: 2026-12-24
purpose: Python Hosting runtime contract and historical evidence, not execution queue
---

# Python Hosting — S12 setup and release

Scoped trusted Python hosting is deployed on A8. The active two-service migration is in [Resume here](NEXT_STEPS.md#resume-here); current verified source, runtime and acceptance are in [handoff](HANDOFF_NEXT_CHAT.md). Earlier S12/PY/F-series evidence and exact setup recipes remain in the previous complete plan (pre-v1 record retired). No new scope, implementation or replay is authorized here.

## Scope

One generic trusted Python application type, not app-specific hosting or a PHP sprint. Reuse existing GitHub intake/review, ownership, release, logs, readiness, lifecycle, backups and UI patterns where semantics actually match. The initial `python` capability in `src/shared/hosting-platform.ts` was declarative; the managed Debian HTTP adapter is now deployed.

## Onboarding and runtime direction

Retain the existing Add project entry and its first three cards. Append a fourth card, Python application. GitHub is an intake method, not a runtime type. Both top-level GitHub import and Source inside a selected project reuse the same repository/branch/directory/commit review; the latter has a known project type. Suggest Static, Node or Python using actual entrypoints, manifests and build structure, not filename presence alone. For example, a Vite frontend alongside a Python server belongs to Python Hosting; a frontend-only npm build is not necessarily a Node server. Ambiguous selections remain editable and must not trigger installation on detection alone.

After the owner reviews the detected plan, prepare dependencies, optional frontend build, owned port/data and service, then deploy and verify with the fewest necessary interactions. Stop at concrete missing prerequisites (native packages, secrets, ambiguous entrypoint) and allow correction/resume; no guessed credentials or hidden installation of host packages. Preserve current Node and Static flows.

Keep runtime/lifecycle separate from HTTP-specific port allocation, readiness, LAN/public links and traffic. Python Hosting is the first HTTP consumer, not a generic process manager yet. Later Applications may reuse runtime adapters for persistent non-HTTP Python/Node workers; Laboratory is a separate future scope for bounded one-shot runs and experiments, not the existing developer Test Lab. See [architecture](ARCHITECTURE.md).

## MVP prerequisite installation and reproducibility

Use the single qualified dedicated Debian 12 ARM64 profile `pockethost-python` and Python 3.11 via reviewed PRoot; host Termux Python serves its own tools. The pinned image/profile and package closure are enforced in [hosting-python-profile.ts](../src/modules/host/hosting-python-profile.ts). Require exact owner-owned profile, source/entrypoint/dependency review and private environment; do not silently install native libraries or change host/guest packages. App release venv and optional frontend build are isolated; the frontend publishes verified dist, not build scratch. Large app data/capacity is separately checked. Do not copy runtime credentials into public Git or logs. The QA guest is not the production container.

### Clean-host setup recipe (Debian ARM64 profile)

Historical qualified recipe (pre-v1 record retired). Fresh physical install is separately gated; do not run it on this production device.

## Real acceptance candidates

IleStoi and PhotoMap are generic pinned Python application examples, not built-in product names. Their present real migration is separately authorized in [active queue](NEXT_STEPS.md#resume-here). Prior S12 fixtures and test-data runs are not production migration evidence.

## Project runtime orchestration

- Separate reserved Python loopback port pool 19400–19431, immutable source/setting revisions, private venv and explicit reviewed data bindings or fixed-working-root layout. Existing runit owns lifecycle; no second supervisor. Require exact selected release and identity, stable readiness, durable intent and unknown-effect reconciliation.
- Source/HTTP/requirements/build metadata are reviewed before staging/prepare; unknown native packages, entrypoints, environment or initialization need review. Settings are immutable release inputs; change via a new verified candidate, not by bypassing manifests. Keep owner-protected UI and safe local/public application routing.
- Code selection/rollback is not SQLite rollback; preserve compatible persistent data and verify source-bind placeholders and sidecars. No live overwrite or implicit recovery of unknown effects. Product snapshot/import limits are separate from the owner-approved operator migration of multi-GB photos.
- The [shared lifecycle contract](HOSTING_LIFECYCLE_STORAGE.md) and [cloud publication contract](CLOUDFLARE_ROADMAP.md) apply. Current protected services, independent panel and all preserved source/data remain outside routine DEV deletion.
- Prior exact implementation and evidence: complete archived runtime orchestration (pre-v1 record retired). No full fresh-device/FR-05, reboot or off-device restore certification.

## Code map

`src/modules/host/python-project-host.ts`, `python-project-runtime.ts`, `python-release-launcher.ts`, `python-frontend-preparer.ts`, `python-runit-lifecycle.ts`, `python-data-snapshot.ts`; `src/shared/python-*`; `src/modules/host/python-project-http.ts` and feature-local Hosting UI. Use [code map](CODE_MAP.md) and current source, not historical line paths.

## Explicit non-goals

PHP, non-HTTP Applications, Laboratory, untrusted isolation, arbitrary packages/upgrades, unrelated refactors, or new public/admin scope. The separately authorized two-service migration and Cloudflare cleanup are closed; no new work until owner direction.

Historical section anchors below preserve references to the complete plan (pre-v1 record retired); not separate instructions.

## Isolated preparation checkpoint

## PY-02 initial runtime contract

## PY-03 adapter preparation

## Selective upstream reuse (source review, 9 December)

## Ordered implementation slices

## Project catalog real-source restart correction
