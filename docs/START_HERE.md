---
status: active
owner: core
last_reviewed: 2026-12-12
purpose: Short entrypoint for the scoped PocketHost MVP
---

# Start here

**Current stage: CF-P01/CF-P02 CLOSED_SCOPED / ACCEPTED; CF-P03 CLOSED_SCOPED, 12 December 2026.** Read [agent rules](../AGENTS.md), [current handoff](HANDOFF_NEXT_CHAT.md), [quality evidence](QUALITY_GATES.md#12-december--cf-p02-named-publication-preflight), [architecture](ARCHITECTURE.md) and [roadmap](ROADMAP.md). Exact A8 LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`; docs-only descendants need no redeploy. Static/Node/Python temporary and Named publication MVP accepted; final shared UX accepted by owner. Guarded deployment preserved three Quick sessions, one Node Named publication and protected apps; Static/Python Named intentionally off. Recovery R01–R05 remains closed scoped. CF-P04/CF-P05 deferred as a separate operational assignment, not a development prerequisite. Next development direction: [Local Agent Integration MVP](LOCAL_AGENT_INTEGRATION_MVP.md). Current A8 Agent remains protected; no runtime switch, data transfer or new public changes without assignment.

F10–F13a focused QA: 11/11, 7/7, 7/7, 11/11 PASS; Mac after each 9/9 + GET PASS. F13b scoped QA complete across v2 and UI-only v3; guarded deployment and Mac catalog 3/3 + GET PASS. [F13b closeout](checkpoints/2026-12-11-python-f13b-closeout.md). F09 full regression (10 December): 254/254 files, 827 backend PASS / 3 SKIP, 110/110 UI files, coverage and build PASS. [F09 evidence](QUALITY_GATES.md#10-december-python-onboarding-release). Prior baseline (9 December): 237/237 files, 1465 PASS / 3 SKIP, static/type/build PASS, zero ESLint warnings; owner accepted. ST-02R deferred; one existing mobile Dashboard console error unclassified. See [acceptance checklist](HANDOFF_NEXT_CHAT.md#final-clean-baseline-and-owner-acceptance--9-december).

S1–S7, CF1 scoped publication, accepted UX, capability catalog, G1–G5 onboarding, local backup/migration, S8C backend/UI, S9 selected import/copy/ZIP/dependency inventory and local S10 monitoring are closed or deployed within their recorded scope. S11A–B fixture-only PASS; actual ingress/auto-apply deferred. P01–P07 repaired existing behavior with targeted A8 QA and guarded deployment; see [closeout evidence](checkpoints/2026-12-07-existing-code-closeout.md). No new feature, public route or whole-product certification implied.

Historical G0–G2 qualified source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`: 486/486 UI, 469 Node PASS, 1 SKIP, 76.11% lines. G1–G5 real private BizPage staging and synthetic persistence across restart were separately qualified. Owner accepted broad UX appearance; latest full visual/native acceptance is not repeated. Preserve the running owned project and protected services.

Local encrypted backup and isolated restore are not off-device recovery proof. See [MVP evidence](MVP_INTEGRATION_CHECKLIST.md). Further CF2/4/5 recovery/endurance and public operations, generic extraction, external delivery, webhooks/auto-apply, PHP, clean-device installation, reboot, endurance and security work remain separately gated. Do not start a later packet without its defined assignment. For a new scoped request use [transport](LOCAL_AGENT_TERMUX.md), [guarded iteration](DEV_ITERATION.md) and [history](checkpoints/README.md).

Python Hosting now supports trusted Debian-profile HTTP applications. Fresh guest and two real synthetic-data application qualifications passed; owner projects remain untouched. Owner interactive acceptance remains separate.
