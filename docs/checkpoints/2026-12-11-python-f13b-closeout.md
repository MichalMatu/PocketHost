---
status: stable
owner: core
last_reviewed: 2026-12-11
purpose: F13b stopped Python project archive scoped closeout
---

# F13b — stopped Python project archive

CLOSED_SCOPED / DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE.
Exact LIVE and QA source `12c7638f5024303f215029f2224765a03f12d5d3`; prior LIVE
`2988823e155d5a88bd83afa02e9bd5b2b8c6a8f3`.
F01–F13a remain closed in their recorded scope.

## Implementation boundary

The feature-local Settings / Danger zone and existing confirmation support
verified stopped Python projects. The Python-specific retirement helper
attests the pinned release, stopped session, free port, unit and registration.
A durable retirement receipt and launch intent precede unpublishing the
unit and verifying supervisor exit. The registry entry and log directory
are detached before the project tree is moved, releasing the reservation.
The private archive contains project, unit, logs and receipts. Snapshots
remain in their existing location. Partial retirement retains recovery
evidence and blocks replay; no automatic recovery or deletion.

Running or unknown projects, unresolved preparation/session/switch evidence
and identity mismatches refuse archival. Prepared but never provisioned
projects remain outside this scope. Same-filesystem retention is required.
No Node-specific retirement call, shared UX changes or owner project
mutation. No new dependency, service supervisor or public access.

## Exact receipts

- [Read-only A8 preflight](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-ux-f13b-preflight-20261211-v1.json): PASS, exact prior LIVE and clean QA, ownership and protected services attested.
- [QA v1](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-ux-f13b-qa-20261211-v1.json): formatting FAIL; six other checks PASS; types/tests not run. First formatter diagnostic failed on the Termux npm wrapper; [direct pinned CLI diagnostic](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-ux-f13b-format-diagnostic-20261211-v2.json) returned the exact formatting diff.
- [QA v2](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-ux-f13b-qa-20261211-v2.json): source `051ae3da29ce3deb82e6304e5da3692af041e1b4`, 10/11 checks PASS, including backend, both typechecks and foundation checks. Eight focused test files selected; 24 transitive mapped files deferred. UI 14/16 PASS, two failures from unsupported assertion matcher.
- [QA v3](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-ux-f13b-qa-20261211-v3.json): exact final source; only UI test assertion changed. Format, admin lint and focused UI suite 3/3 PASS. Backend source unchanged from v2; prior backend evidence retained without repetition. No aggregate per-test backend counts or individual native fixture result in the receipt.
- [Guarded deployment](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-ux-f13b-deploy-20261211-v1.json): done/0, 11:04:35 UTC; UX-LOCK 201 paths PASS, exact LIVE and QA, HTTP reachable and protected services unchanged. No QA repeated in deployment.
- [Mac read-only observation](https://github.com/MichalMatu/local-agent/blob/dde236236a662f5fbe23e337139c856183fd8a7d/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-ux-f13b-after-20261211-v1.json): done/0, 11:06:19 UTC; exact tool/live SHA, Python catalog mobile/tablet/desktop 3/3, API GET 200 with valid shape; zero measured geometry, console or request errors.

## Acceptance boundary

Backend and UI fixture qualification passed within selected scope; no
owner project archived. The live visual observation covers only the catalog:
populated Python Settings / Danger zone was not captured by the existing
allowlisted lab. Its interaction behavior is covered by targeted UI tests,
not a real owner workflow. No new full regression after F09, real owner
archive acceptance, off-device recovery or reboot qualification.
No further autonomous feature work is authorized. Follow the
[current handoff](../HANDOFF_NEXT_CHAT.md) and [agent rules](../../AGENTS.md).
