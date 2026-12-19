---
status: stable
owner: product
last_reviewed: 2026-12-19
purpose: Concise accepted MVP features and evidence boundaries
---

# PocketHost MVP acceptance

**Owner state:** current private-LAN MVP and browser UX accepted for the present stage. **Engineering state:** A8 source G0–G2 PASS at `d2bacd0`; current DEV checkout and accepted scoped UX closeout are recorded in the [current handoff](HANDOFF_NEXT_CHAT.md). These are deliberately different milestones.

| Area                                  | Established evidence                                                                                                                       | Boundary                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Admin/dashboard and Local Agent       | Owned A8 panel deployment, diagnostics, scoped UI and HTTP route checks                                                                    | Do not expose admin publicly                                                        |
| SSH and interactive terminal          | Dedicated SSH lifecycle and browser interactive session previously PASS                                                                    | Keep independently managed SSH services protected                                   |
| Static Hosting                        | Owned HTML publish, serve/update/rollback and active ZIP export→isolated reimport with matching content                                    | Do not equate API round-trip with every browser ZIP edge case                       |
| Trusted Node Hosting                  | Create/stage/deploy/readiness/logs/update/stop/start/rollback PASS on A8                                                                   | Source runs as Termux UID, without untrusted-code isolation                         |
| Deployments / logs / hosting overview | Owned project inventory, scoped logs and direct links verified                                                                             | No claim of public domain/TLS cutover                                               |
| Services / Runit                      | Dedicated SSH lifecycle/key management, MQTT local lifecycle/explorer, Runit diagnostic inventory and existing fixed-worker lifecycle PASS | No MVP Add Service or arbitrary third-party adoption; actual external MQTT deferred |
| Backups                               | Local encrypted Node Restic snapshot and isolated staging restore of 10/10 files verified                                                  | Not a full-device or off-device disaster-recovery qualification                     |
| MQTT, health, autostart               | Loopback MQTT and manual diagnostics PASS; 3 boot hooks observed                                                                           | Actual Android post-reboot recovery not qualified                                   |
| G0–G2                                 | 486/486 UI, Node 469 PASS / 1 SKIP and 76.11% line coverage                                                                                | Current release/source SHA remain separate                                          |

**Source evidence:** [quality gates](QUALITY_GATES.md), [current handoff](HANDOFF_NEXT_CHAT.md), [hosting and backup acceptance records](MVP_INTEGRATION_CHECKLIST.md), and [21 November device checkpoint](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/checkpoints/2026-11-21-pocket-host-mvp-handoff.md). Older checkpoints are in [Git history](checkpoints/README.md).

## Cloudflare CF-P01 — 12 December

CLOSED_SCOPED / ACCEPTED: common temporary HTTPS publication path for Static, Node and Python. [Exact quality evidence](QUALITY_GATES.md#12-december--cf-p01-temporary-https-parity) and [acceptance boundary](https://github.com/MichalMatu/PocketHost/blob/013591ef806a5c1f3b4bb6e301bd53a411c62424/docs/HANDOFF_NEXT_CHAT.md#cf-p01--temporary-https-handoff). Static real public HTTPS automated PASS; Node/Python manual owner acceptance PASS. Final read-only inventory found one active session per runtime; owner confirmed intentional retention; further Cloudflare packets remain separately gated.

## Cloudflare CF-P02 — 12 December

CLOSED_SCOPED / ACCEPTED: common Named publication for Static, Node and Python on one owned tunnel. Owner accepted three real HTTPS fixture markers, independent Static unpublish/republish and final shared UX. A8 LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`; focused QA, guarded deployment, Node HTTPS before/after, DNS/routing continuity and Static 3/3 visual checks PASS. Final inventory: three Quick sessions and one Node Named; Static/Python Named intentionally disabled. [Handoff](https://github.com/MichalMatu/PocketHost/blob/013591ef806a5c1f3b4bb6e301bd53a411c62424/docs/HANDOFF_NEXT_CHAT.md#cf-p02--named-publication-closed-scoped), [evidence](QUALITY_GATES.md#12-december--cf-p02-named-publication-preflight). Ongoing HTTPS status refresh and expanded Lab recapture deferred; no production migration, full regression or recovery/endurance qualification implied.

## Python Hosting scoped release — 10 December

Trusted Python Hosting is deployed on the A8 with a qualified Debian ARM64 guest. Generic runtime, PhotoMap and IleStoi with synthetic data, mapped QA, protected-service readback and 15/15 post-deploy views passed. See [release evidence](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/checkpoints/2026-12-10-python-hosting-release.md). Owner hands-on acceptance and populated live project workflows are separate. No real data imported or public routing enabled.

## Previous release acceptance — 9 December

Historical private-LAN MVP acceptance remains valid within its recorded scope. ST-01–ST-04 stabilization is CLOSED_SCOPED. Final release QA at 4d7ace0: 237/237 files, 1465 PASS, 3 SKIP, zero ESLint warnings; guarded deployment, scoped browser readback and merged branch retirement PASS. The owner confirmed hands-on panel acceptance on 9 December; CL-01–07 are CLOSED_SCOPED. A8 QA/DEV ref synchronization and read-only panel preflight passed at `9b284294`. New development requires a separate authorized scope. See [final checklist](https://github.com/MichalMatu/PocketHost/blob/0838c2f725de80eccab48d273be6517fd4aa150b/docs/HANDOFF_NEXT_CHAT.md#final-clean-baseline-and-owner-acceptance--9-december). ST-02R is deferred to Companion/Shizuku, not a Basic Hosting gate. Physical reboot, off-device restore, WAN, and other separately gated operations remain outside routine QA.

## Functional audit follow-up

A1–A3 evaluations are closed within their recorded scopes. A3 terminal stop completion deployed at live `05e04b0`; A1 automatic lock recovery and A2 administrative queue splitting are deferred after isolated evidence and value/complexity review. A2 synthetic contention and FIFO/refusal recovery reproduced on A8, with no runtime change. A4–A7 remain conditional debt or separately gated scope. The accepted private-LAN MVP remains unchanged; no new whole-product acceptance or actual backup/recovery qualification is claimed. See [handoff](HANDOFF_NEXT_CHAT.md) and [roadmap](ROADMAP.md). Optional 2B is the next concrete feature only if removable media is present and needed; no mandatory expansion.

## After v1

1. **Repository cleanup and handoff:** maintain a small current documentation tree and unmodified Git ancestry. No production service changes for docs-only maintenance.
2. **Selective upstream evaluation:** compare `himalayladha/termux-hosting-panel` ideas, licenses and tests before implementing feature-bounded replacements. See [reuse strategy](UPSTREAM_REUSE_STRATEGY.md).
3. **Optional later work:** off-device Restic recovery, Android reboot G3, public ingress policy, broader runtimes and stronger isolation. Treat these as new product decisions, not retroactive reasons to fail the accepted private-LAN MVP.

Post-v1 Sprints 1–7 and scoped CF1 implementation/DEV acceptance are closed. Owner confirmed manual public HTTPS reachability and subsequent real two-site panel restart continuity passed. Independent real stop, worker-crash recovery and endurance qualification remain separate evidence gaps. The final UX package is ACCEPTED / CLOSED_SCOPED as of 4 December 2026. CF3 account setup is deployed with focused QA and local readback; owner real-account read and save/reload acceptance passed; three CF3 follow-ups deployed and scoped QA/visual measurements passed. CF2, CF4–CF5 and remaining unimplemented S8–S12 scopes are separately gated; see [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md) and [roadmap](ROADMAP.md). A new owner-authorized scope is required before starting further work; all deferred scopes retain their approval gates.

## Hosting Recovery & Autostart

Priority owner request, 11 December 2026. A real A8 reboot exposed a recovery gap; the panel came back but previously running Python apps did not. Node/Static appear stopped in owner screenshots; audit previous intent rather than assume they should all start. See [evidence](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/checkpoints/2026-12-11-python-live-onboarding.md).

- R01 — audit existing Static/Node/Python state machines, service ownership, boot hooks and durable records; restore previously running owned Python projects without reimport, data mutation or weakening identity guards. Resolve stale marker only via verified reconciliation (no live matching process/group, free reserved port, exact release and unit, no unresolved switch/archive/lock intent); ambiguous evidence remains unknown.
- R02 — define common durable desired-running/stopped state and per-project recovery policy, with separate boot restoration and crash restart semantics. Explicit Stop wins and survives restart; do not infer opt-in from a legacy PID or active release. Migration defaults conservative; preserve existing running workloads and never start historically stopped workloads. Retain the single existing runit supervisor; use its capabilities, not a competing scheduler. Design bounded attempts/backoff and terminal failed state; ensure panel-only restart does not restart healthy applications.
- R03 — implement runtime adapters for Static, Node and Python, reusing existing lifecycle and ownership contracts. Exact process identity, release, reserved port and readiness evidence before declaring running. Reconcile startup after Termux and Wi-Fi become ready without HTTP-only ownership claims, duplicate processes, or mutation on read-only GET. Respect explicit manual stop, concurrent lifecycle locks and recovery intent. Never relaunch public tunnels implicitly.
- R04 — feature-local project settings using existing components: simple Auto restart/restore option(s), meaningful observed state and recovery reason, manual retry where safe. No extra global menu, new styles or redesign. Verify policy UX before implementation where ambiguity remains.
- R05 — grouped targeted tests for each runtime and common policy: stale PID/reused PID, occupied port, stale marker, failed readiness, explicit stop across reboot, crash budget, delayed network, panel-only restart preserves PID, repeated reconciliations idempotent, protected services unchanged, data/release preserved. A8 guarded QA/deploy; real synthetic crash/reboot qualification only with scoped approval. Record exact outcomes; finish remaining 15 PhotoMap visual observations when apps healthy. Full owner acceptance separate.

**12 December closeout: R01–R05 CLOSED_SCOPED / DEPLOYED_SCOPED** at `d62dc05bacee878a6f6bc940969738b91b84fbd3`. R01 manual Python recovery and 42/42 earlier Python visual observations complete. R02–R05 focused QA, guarded deployment and current read-only verification complete; see [quality evidence](QUALITY_GATES.md#12-december--recovery-mvp-closeout). Four running workloads return HTTP 200; the source-staged Node project remains intentionally stopped. Actual physical reboot/crash after opt-in, owner interactive acceptance and unrelated deferred suites are not certified. Owner requires existing shared UX patterns, no new styles or supervisor. Owner subsequently approved Cloudflare development under FAST FLOW and 80/20; see [current publication plan](CLOUDFLARE_ROADMAP.md#12-december--source-audit-and-unified-product-direction). Real public operations remain separately gated.
