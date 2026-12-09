---
status: accepted
owner: core
last_reviewed: 2026-12-09
purpose: Current scoped qualification and historical evidence boundaries
---

# Quality gates

**Current:** ST-01–ST-04 CLOSED_SCOPED. Last verified A8 LIVE `1f48b631eb19adbfef05437e6afbb1a8276c2a90`; regression source `eb23a6c3f8e937a8e43f43fe0fb558349b5d7852` has identical runtime and test files. ST-03A–D: 65 distinct files PASS (55 Node, 10 UI; 68 invocations); six other mapped files retain historical scoped PASS. [Exact receipts and limitations](HANDOFF_NEXT_CHAT.md#st-03--st-04-closeout--9-december). No new full-suite aggregate, coverage, browser visual or clean-device certification. CL-04: corrected test fixture, changed Admin lint, root/admin types and Vite build PASS at 6061606; nine additional Node files PASS, foundation documentation checks FAIL pending requalification. See current handoff. Final owner acceptance is pending. ST-02R is deferred; original audit mapping remains incomplete.

Historical P01–P07 focused QA and seven guarded deployments passed on A8 at the 7 December baseline `7e44b688d29ec004f777152e1588bae37bdc8ec2`; [exact evidence](checkpoints/2026-12-07-existing-code-closeout.md).

Historical G0–G2 at `d2bacd081ad0879d49a08e3c7fd97789185ad6e4` (23 November): structure/docs/boundaries/budgets, format, lint/types, Vite build PASS; Node 469 PASS / 1 SKIP; UI 486/486 under former filter; coverage 76.11% lines, 81.72% branches, 80.50% functions. G3 physical reboot, broad restore and resilience not certified. [Full historical gate register](https://github.com/MichalMatu/PocketHost/blob/7e44b688d29ec004f777152e1588bae37bdc8ec2/docs/QUALITY_GATES.md) preserves commands, SHA, failed attempts, skipped/deferred cases and receipts.

## Sprint 4 closure — layered QA

Historical layered quality evidence: 503 Node PASS / 1 SKIP and 490 UI PASS at earlier sources; subsequent focused backup repair; not a current aggregate.

## Sprint 5 closure — Traffic Analytics

Collector, history, bounded performance and scoped API/UI integration qualified; existing-project live adoption not established.

## Engineering constraints

New production files: 24 KiB / 700 lines; test files: 32 KiB / 1200 lines; pinned oversized files must not grow. No privileged host imports in browser. A8-only execution, exact SHA, standing routine QA consent; Fast Flow deployment is not QA. Docs-only changes do not rebuild or restart.

## Sprint 6 closure — SQLite Studio

Native read-only isolated SQLite and scoped integration/performance qualified; no customer database used.

## Sprint 7 closure — Application Starters

Historical 191/191 mapped UI and isolated fixtures PASS, scoped deployment; no live runtime rollback qualification.

## CF1 scoped QA and DEV deployment

Historical isolated origin/connector, UI and scoped deployment qualified; owner confirmed manual public HTTPS.

## CF1 UX closeout — 2026-11-25

Historical clipboard mocks and UX correction qualified; not a fresh WAN or physical browser claim.

Current scope uses [agent rules](../AGENTS.md), [guarded iteration](DEV_ITERATION.md) and [current handoff](HANDOFF_NEXT_CHAT.md).
