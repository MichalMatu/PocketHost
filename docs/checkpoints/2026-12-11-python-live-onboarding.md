---
status: active
owner: core
last_reviewed: 2026-12-11
purpose: Real Python onboarding and delayed supervisor readback qualification
---

# Real Python onboarding — 11 December 2026

**DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE.** Exact qualified and deployed code: `49ccf4d7e9167a3dcde37bc0b0d8dfee8f29d82f`. Both owner-requested real test applications remain running in the private LAN; do not archive them until the owner requests it.

## Evidence

All execution was through the paired Samsung A8 Local Agent. Immutable task receipts are in `MichalMatu/local-agent:agent-control` under `.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/`.

| Receipt (task ID) | Outcome |
| --- | --- |
| pockethost-a8-python-onboarding-dry-20261211-v1 | Both actual GitHub previews PASS, 20 negative configuration cases PASS, invalid commit refused, inventory unchanged |
| pockethost-a8-python-onboarding-ilestoi-20261211-v1 | Real import, dependency preparation, provision, start, readiness, HTML/JS/CSS PASS |
| pockethost-a8-python-onboarding-photomap-20261211-v1 | Real import and frontend build PASS; provision returned selected release but initial supervisor readback stayed unknown |
| pockethost-a8-python-photomap-provision-diagnostic-20261211-v1 | Exact selected release, registered unit, stopped runit, no marker, free port verified without mutations |
| pockethost-a8-python-photomap-start-20261211-v1 | Exact existing release started once; both LAN pages and health HTTP 200; PhotoMap JS/CSS assets HTTP 200 |
| pockethost-a8-python-onboarding-runit-qa-20261211-v2 | 5/5 focused checks PASS: format, admin lint, types, code budgets, Python UI interaction |
| pockethost-a8-python-onboarding-catalog-drift-20261211-v1 | Both target projects verified active and ready; two earlier catalog rows absent, cause unconfirmed |
| pockethost-a8-python-onboarding-runit-deploy-20261211-v2 | Guarded deployment PASS; exact live SHA and protected services verified; both application PIDs and start ticks unchanged, HTTP and health 200 before/after |

The initial QA invocation was rejected for an invalid flag and executed no tests. The first deployment invocation stopped before any deployment because the catalog size changed from four to two. Read-only diagnosis confirmed both intended targets remained unchanged; the second deployment used that verified two-project inventory. No restoration or deletion was performed by this work.

## Real applications

| Application | Pinned source commit | Private LAN | Runtime identity |
| --- | --- | --- | --- |
| IleStoi.pl | `ea1b300351d6519ba387d08cb22d6aea2b204d2c` | `http://192.168.0.16:19400/` | `python-0e059b0fe4224f9ca4eb5cca747aab10`, `r-e0da7d0cf92a4ea48f7f23dd8961d5bb` |
| PhotoMap.pl | `d7c46ba6bd6a6c6677e7c5a90ca1cd3ff8f6413f` | `http://192.168.0.16:19401/` | `python-2bdc4df7d3b84915b5228a7e88bdcf20`, `r-b89e2a17495446a5a298fb90f512e5d8` |

Both use fresh test data, separate owned releases and ports; no production DB migration, WAN publication or DNS change. IleStoi requires reviewed native guest packages, custom host/port variables, readiness path, initialization and persistent working-root paths. PhotoMap requires reviewed npm build command mapping, custom HTTP variables, SQLite/data bindings and environment configuration. Never guess secrets, execute arbitrary package scripts or hardcode application-specific configuration in generic hosting.

## Scoped correction

The prior first-deployment client only repeated eight 250 ms readbacks of a newly provisioned unit. Real PhotoMap exceeded that window, although the later read-only probe confirmed safe stopped ownership. The deployed fix permits up to 30 readbacks with 500 ms intervals and a 15-second monotonic admission window; a catalog request retains its existing independent timeout. Identity, name, creation time, candidate, active release and port must remain exact. No provisioning POST is replayed. A changed or unresolved observation still stops the flow. Tests cover delayed attachment, changed identity and timeout, and verify only one provisioning mutation.

## Acceptance boundary

Real API onboarding and LAN HTTP/asset checks passed; this is not a full end-to-end interactive browser acceptance of the live onboarding form or either application's features. Owner visual review is pending. Application-specific configuration remains explicitly reviewed; better generic configuration discovery is a separate refinement, not a passed automation claim. Keep both projects running for owner review. Archive only after explicit request and exact stopped ownership verification. No unrelated feature scope or repeated full regression.
