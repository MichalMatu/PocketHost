---
status: stable
owner: core
last_reviewed: 2026-12-10
purpose: S12 scoped engineering release evidence
---

# Python Hosting release — 10 December

**DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE.** Engineering release gates
for the trusted private-LAN Python feature passed. Exact live source
`674f532937e5d07f47e069599e6c0808631e6be9`; exact tested runtime code
`e63d656edb9362bb514cfc69c70063ce2ce1346c` differs only by handoff docs.
Lab-only qualified source `74329b5015c28d2cdbe083dd28daba428d15ec13` is not deployed.

| Gate                               | Result                                                         |
| ---------------------------------- | -------------------------------------------------------------- |
| Mapped source regression           | 296 Node PASS, 2 SKIP, 44 files; 18/18 UI files                |
| Fresh dedicated Debian ARM64 guest | Generic runtime and both pinned real-source applications PASS  |
| Guarded deployment                 | Profile selected; exact LIVE, HTTP and protected services PASS |
| Shared UX before/after             | 9/9 views each, 4/4 GETs each                                  |
| Dedicated Python catalog/create    | 6/6 views, Python catalog GET HTTP 200 / valid shape           |
| Lab extension                      | 11/11 selected A8 checks PASS                                  |

- [Source regression receipt](https://github.com/MichalMatu/local-agent/commit/865e35a30d3bc401bf2d83b763e9d755fa6e5511).
- [Fresh guest generic qualification](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-python-fresh-guest-qualification-20261210-v1.json).
- [Fresh guest real PhotoMap/IleStoi](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-python-fresh-guest-real-apps-20261210-v1.json): synthetic state only, real pinned sources, preparation, HTTP and lifecycle.
- [Preflight PASS](https://github.com/MichalMatu/local-agent/commit/0608e9658d5b8d95ce56ff777885012c364326c1) (first request did not start because of insufficient task budget).
- [Guarded deployment receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-python-deploy-20261210-v1.json): explicit owner-only selection of `pockethost-python`, loopback API enabled, trusted-lan authorized, empty Python catalog, protected services unchanged. Finished 15:06:47 UTC.
- [Shared post-deploy observation](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-python-after-20261210-v1.json).
- [Tooling QA PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-python-lab-tooling-qa-20261210-v2.json): initial syntax/format failure corrected in `74329b5`; no panel restart.
- [Dedicated Python observation](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-python-dedicated-views-20261210-v1.json): finished 15:19:54 UTC, zero overflow, overlap, unlabeled or small controls, JS/console errors and failed requests. Screenshots remain local; receipt establishes geometry, not human aesthetic review.

## Boundary and next action

No production application imported, started or migrated; actual LIVE catalog
was empty. Full populated project-detail browser interaction, authenticated
real GitHub import latency and real end-to-end LAN mutations were not
established by these read-only observations. Fresh guest on existing A8 is
not a fresh physical device qualification. Native managed preparation,
public/WAN routing, off-device recovery and untrusted isolation remain
outside scope. PRoot is not a security sandbox. Owner can now review the
private-LAN panel and select a trusted project for actual hosting. Do not
start another feature or repeat completed QA merely to close documentation.
