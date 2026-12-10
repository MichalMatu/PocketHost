---
status: stable
owner: product
last_reviewed: 2026-12-10
purpose: Concise accepted MVP features and evidence boundaries
---

# PocketHost MVP acceptance

**Owner state:** current private-LAN MVP and browser UX accepted for the present stage. **Engineering state:** A8 source G0–G2 PASS at `d2bacd0`; current DEV checkout and accepted scoped UX closeout are recorded in the [current handoff](HANDOFF_NEXT_CHAT.md). These are deliberately different milestones.

| Area                                  | Established evidence                                                                                    | Boundary                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Admin/dashboard and Local Agent       | Owned A8 panel deployment, diagnostics, scoped UI and HTTP route checks                                 | Do not expose admin publicly                                    |
| SSH and interactive terminal          | Dedicated SSH lifecycle and browser interactive session previously PASS                                 | Keep independently managed SSH services protected               |
| Static Hosting                        | Owned HTML publish, serve/update/rollback and active ZIP export→isolated reimport with matching content | Do not equate API round-trip with every browser ZIP edge case   |
| Trusted Node Hosting                  | Create/stage/deploy/readiness/logs/update/stop/start/rollback PASS on A8                                | Source runs as Termux UID, without untrusted-code isolation     |
| Deployments / logs / hosting overview | Owned project inventory, scoped logs and direct links verified                                          | No claim of public domain/TLS cutover                           |
| Services S1–S4                        | Full fixed-worker owned lifecycle PASS including archive/restore/retire                                 | Arbitrary third-party workers not admitted implicitly           |
| Backups                               | Local encrypted Node Restic snapshot and isolated staging restore of 10/10 files verified               | Not a full-device or off-device disaster-recovery qualification |
| MQTT, health, autostart               | Loopback MQTT and manual diagnostics PASS; 3 boot hooks observed                                        | Actual Android post-reboot recovery not qualified               |
| G0–G2                                 | 486/486 UI, Node 469 PASS / 1 SKIP and 76.11% line coverage                                             | Current release/source SHA remain separate                      |

**Source evidence:** [quality gates](QUALITY_GATES.md), [current handoff](HANDOFF_NEXT_CHAT.md), [hosting and backup acceptance records](MVP_INTEGRATION_CHECKLIST.md), and [21 November device checkpoint](checkpoints/2026-11-21-pocket-host-mvp-handoff.md). Older checkpoints are in [Git history](checkpoints/README.md).

## Python Hosting scoped release — 10 December

Trusted Python Hosting is deployed on the A8 with a qualified Debian ARM64 guest. Generic runtime, PhotoMap and IleStoi with synthetic data, mapped QA, protected-service readback and 15/15 post-deploy views passed. See [release evidence](checkpoints/2026-12-10-python-hosting-release.md). Owner hands-on acceptance and populated live project workflows are separate. No real data imported or public routing enabled.

## Previous release acceptance — 9 December

Historical private-LAN MVP acceptance remains valid within its recorded scope. ST-01–ST-04 stabilization is CLOSED_SCOPED. Final release QA at 4d7ace0: 237/237 files, 1465 PASS, 3 SKIP, zero ESLint warnings; guarded deployment, scoped browser readback and merged branch retirement PASS. The owner confirmed hands-on panel acceptance on 9 December; CL-01–07 are CLOSED_SCOPED. A8 QA/DEV ref synchronization and read-only panel preflight passed at `9b284294`. New development requires a separate authorized scope. See [final checklist](HANDOFF_NEXT_CHAT.md#final-clean-baseline-and-owner-acceptance--9-december). ST-02R is deferred to Companion/Shizuku, not a Basic Hosting gate. Physical reboot, off-device restore, WAN, and other separately gated operations remain outside routine QA.

## Functional audit follow-up

A1–A3 evaluations are closed within their recorded scopes. A3 terminal stop completion deployed at live `05e04b0`; A1 automatic lock recovery and A2 administrative queue splitting are deferred after isolated evidence and value/complexity review. A2 synthetic contention and FIFO/refusal recovery reproduced on A8, with no runtime change. A4–A7 remain conditional debt or separately gated scope. The accepted private-LAN MVP remains unchanged; no new whole-product acceptance or actual backup/recovery qualification is claimed. See [handoff](HANDOFF_NEXT_CHAT.md) and [roadmap](ROADMAP.md). Optional 2B is the next concrete feature only if removable media is present and needed; no mandatory expansion.

## After v1

1. **Repository cleanup and handoff:** maintain a small current documentation tree and unmodified Git ancestry. No production service changes for docs-only maintenance.
2. **Selective upstream evaluation:** compare `himalayladha/termux-hosting-panel` ideas, licenses and tests before implementing feature-bounded replacements. See [reuse strategy](UPSTREAM_REUSE_STRATEGY.md).
3. **Optional later work:** off-device Restic recovery, Android reboot G3, public ingress policy, broader runtimes and stronger isolation. Treat these as new product decisions, not retroactive reasons to fail the accepted private-LAN MVP.

Post-v1 Sprints 1–7 and scoped CF1 implementation/DEV acceptance are closed. Owner confirmed manual public HTTPS reachability and subsequent real two-site panel restart continuity passed. Independent real stop, worker-crash recovery and endurance qualification remain separate evidence gaps. The final UX package is ACCEPTED / CLOSED_SCOPED as of 4 December 2026. CF3 account setup is deployed with focused QA and local readback; owner real-account read and save/reload acceptance passed; three CF3 follow-ups deployed and scoped QA/visual measurements passed. CF2, CF4–CF5 and remaining unimplemented S8–S12 scopes are separately gated; see [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md) and [roadmap](ROADMAP.md). A new owner-authorized scope is required before starting further work; all deferred scopes retain their approval gates.
