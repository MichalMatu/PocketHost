---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Scoped quality evidence and final release gate status
---

# Quality gates

Latest live evidence is recorded in the [current handoff](HANDOFF_NEXT_CHAT.md). Complete historical quality receipts (pre-v1 record retired) remain immutable; a scoped test does not certify a later candidate.

## 22 December — PR2 baseline

Exact A8 LIVE `27cd5d13`: structure and boundaries PASS, documentation context budget and Node controller line budget FAIL. M3 scoped tests/types/UX-LOCK, build and served verification remain PASS. Read-only Lab 111/111 renders (fixed scopes), not whole-product interaction. [Current findings and corrective gate](PRODUCT_READINESS_2_AUDIT.md). Previous formal FR-03 release gate applies to its exact recorded source, not a later private rollout.

## 16 December — shared foreground refresh

Shared foreground refresh, stable layout, and scoped UI were qualified. Reuse the [hosting lifecycle evidence](HOSTING_LIFECYCLE_STORAGE.md) rather than replaying accepted tests.

## 16 December — HLC-01 flat workspace closeout

One flat Termux menu for Packages, Files, Terminal, Archives, Project backups, System backups, Platform, Runit and Processes. Focused QA, rollout and owner visual acceptance passed; broad geometry and inventory checks remain scoped separately.

## 15 December — HLC-01 scoped rollout

Compact Runit accepted. [Focused QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/2ec9868194dd2eb6a670b91014f37ba63daea7a6) and [guarded rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/104de206bf9fa178d2b38047583f0395896dbc79) passed. Owned SSH and MQTT loopback qualified, not reboot or external broker.

## 15 December — management and Termux closeout

Source, backend, frontend and production build gates passed on the qualified source. Read-only LIVE verification was separate; no fresh install, reboot or FR-04D completion claim.

## 13 December — FR-03 release

Scoped product release and guarded A8 rollout passed. See [final acceptance](FINAL_RELEASE_ACCEPTANCE.md). Full clean-install and owner journey remain separate.

## 12 December — Local Agent Integration MVP

LA-01–04 focused integration, retention and guarded release passed. Private Git pairing produced a real task and receipt. Managed-only lifecycle and byte-exact incremental raw console were later verified in [FR-01B](https://github.com/MichalMatu/local-agent/commit/e168ad0320044001bc51ab268ba8cbbde25d7b71).

## 12 December — CF-P03 production readiness

Named recovery and readiness qualified within scope. CF-P04 and CF-P05 remain separate.

## 12 December — CF-P02 named publication preflight

Accepted focused QA, owner UX and independent publication. Exact visual and rollout evidence is in the historical register.

## 12 December — CF-P01 temporary HTTPS parity

Accepted: 19/19 production, 4/4 Lab and 27 visual observations. Node/Python manual acceptance and Static automated marker; not full regression.

## 12 December — Recovery MVP closeout

R01–R05 deployed and closed in scope. Physical reboot and crash recovery were not certified.

## 10 December Python onboarding release

Trusted Debian ARM64 runtime, synthetic projects and scoped live evidence. See [Python Hosting plan](PYTHON_HOSTING_PLAN.md).

## F10–F12 scoped UX qualification

Lifecycle actions, Logs, source review and later F13 archive qualification are documented in the historical register.

## 9 December final release qualification

Exact `4d7ace037339b3d0c6a3c310565498d2ad1e33a3`: 237/237 files; 1465 PASS, 3 SKIP; scoped deploy PASS and owner CL-06/07 acceptance.

## Final existing-code hardening — 9 December

Historical scoped evidence retained in the linked register.

## Sprint 4 closure — layered QA

Historical scoped evidence retained in the linked register.

## Sprint 5 closure — Traffic Analytics

Historical scoped evidence retained in the linked register.

## Engineering constraints

Run project QA only on the paired A8. Record exact base/head, tested files and immutable result; keep protected services and data unchanged. No blind retries after unknown execution, old DEV updater or blanket repeat of accepted tests.

## Sprint 6 closure — SQLite Studio

Historical scoped evidence retained in the linked register.

## Sprint 7 closure — Application Starters

Historical scoped evidence retained in the linked register.

## CF1 scoped QA and DEV deployment

Historical scoped evidence retained in the linked register.

## CF1 UX closeout — 2026-11-25

Historical scoped evidence retained in the linked register.
