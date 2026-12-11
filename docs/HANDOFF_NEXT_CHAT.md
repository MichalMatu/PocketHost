---
status: active
owner: core
last_reviewed: 2026-12-11
purpose: Current Python Hosting release checkpoint and accepted baseline
---

# PocketHost — current handoff

## Next-chat entry — Hosting Recovery & Autostart (priority)

Owner 11 December: autonomously continue after current recovery qualification, then next useful scope; do not ask routine QA questions. All three hosting types must use the same existing status and UX conventions, existing components, layout and styles. No invented custom styling/layout. Audit the current Node and Static patterns and reuse canonical actions, including one-click checked Start where safe. Do not equate distinct internal states without evidence; map actual state consistently. Do not restart healthy processes or enable auto-restart for intentionally stopped projects. R01 Python manual check-and-start DEPLOYED_SCOPED at `70d277ce5b91f96fa6a23f019069d991d565446a`. QA v4 9/9 PASS; code-budget refactor and UX Lock 205 paths PASS. At 16:08:27 UTC both previously running owned Python releases recovered via exactly one successful POST each; LAN HTML and readiness HTTP 200, same releases and ports, fresh verified process identities; protected services unchanged. Continue R02/R03 common policy and R04/R05; no new UX styles.

User confirmed physical A8 reboot and later recovery of Mac LAN access; panel screenshot and A8 readback at 15:28:27 UTC confirm panel/catalog 200, IP 192.168.0.16, both Python apps unknown/503. Read-only task `pockethost-a8-python-reboot-lifecycle-diagnostic-20261211-v1` at 15:29:56 UTC proves both exact owned Python units down, persisted running phase and stale session marker, former child and launcher PIDs absent, digest verified, no switch/archive intent. Node and Static screenshots show stopped; their previous desired state and exact reboot behavior still require audit. Do not equate stopped with a crash or automatically start formerly stopped workloads.

Next scope requested: common recovery and per-project autostart/restart policy for Python, Node.js and Static. See [Recovery plan](MVP_EXECUTION_PLAN.md#hosting-recovery--autostart). The two previously running owned Python releases have been reconciled using the supported verified recovery path. Never simply delete stale markers or start with an unverified process/port. Preserve data, release, ownership and protected services. No blind retries, no new supervisors, no WAN/tunnel republishing. All previous onboarding and Traffic feature code remains deployed in the new LIVE `70d277ce5b91f96fa6a23f019069d991d565446a`. Visual qualification 42/42 across two deployed SHAs (27 at `67db7d6b`, remaining 15 at `70d277ce`); restored Mac LAN preflight PASS and final capture PASS at 16:13:37 UTC. No blind repeat of completed captures. Manual recovery is qualified for the two owned apps; automatic reboot/crash recovery is not implemented or qualified. Resolve actual main HEAD, read AGENTS.md and checkpoint; GitHub Connector + paired Local Agent only. A further physical reboot for acceptance requires explicit owner consent.

## Next sprint after handoff — Cloudflare publishing

Owner 11 December: finish the original Recovery R01–R05 scope, qualification and handoff first. Do not start Cloudflare implementation in this sprint. Next chat resumes the [Cloudflare publication expansion](CLOUDFLARE_ROADMAP.md#11-december--owner-requested-publication-expansion-next-after-recovery-r01r05): temporary publishing for Static, Node.js and Python; permanent domains/subdomains via Cloudflare API; persistent owned A8 connector recovery; shared existing UX and qualification. Preserve all existing tunnels and DNS; real public operations remain separately gated. No current project publication or DNS change authorized by this handoff.

## Recovery R01 audit / R02 implementation order

Source inspection at `2170065586ad00753b146ded606ab83e5801be24`: Node has durable desired state, last-good release and process proof (node-runit-records.ts); existing health policy is pure and does not execute. Node starts via runit once with a down marker, and current UI requires Confirm stopped state before Start when observed stopped but desired running. Python has a durable phase and proof, one-shot runit and explicit verified stale-session recovery, not an independent persistent auto-start setting. Static uses an owned detached process and stored PID/ticks, not a runit service; Start already checks a free reserved port and refuses a present unverified process. Panel startup enables LAN gateway restoration, not automatic hosted app startup. Termux boot inspection observes scripts only, not actual boot success.

Use existing shared `hosting-health-policy.ts` (manual stop wins, unknown/ownership blocks, cooldown and max attempts) as the policy foundation, not a parallel supervisor. First R02A: define a pure common recovery-intent/policy contract with distinct boot and crash opt-ins, conservative legacy defaults and bounded retry decisions; do not infer consent from previous PIDs. R02B: durable per-project persistence under each existing ownership/lifecycle lock, stop wins across interrupted actions, record attempt before execution, never start on GET. R03: adapters enforce exact release, unit/port and process identity; Static retains its verified owned process model, Node/Python retain runit once. Ambiguous evidence stays blocked; no public tunnel restart. R04: same existing buttons, status presentation, placement and settings components, one checked start (Node drift no unnecessary stop-then-start), no new styles. R05: scoped QA and guarded rollout; physical reboot/crash remains separately gated. R01 manual recovery and visual scope closed; R02A next. No claim that all runtime state/UX is already unified.

## Python onboarding and Traffic — final scoped status, 11 December

DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE. Historical LIVE `67db7d6bd89ac5d7f74e64cc534168ebbb476c91`, independently attested by A8 at 14:39:54 UTC; superseded by recovery LIVE `70d277ce`. Implementation, focused QA, guarded deployments, actual source previews and real Traffic API evidence are complete. Both apps remained HTTP 200 with unchanged release, port, PID and start ticks. No further feature changes planned in this scope.

Read-only detail Lab tool `f95c13f59026c463f310cd4475cedd40a59d691e`: A8 mapped QA 4/4 PASS. Mac observations: IleStoi 21/21, PhotoMap 6/21, total 27/42 rendered/captured with zero geometry/control/JS failures in those views. PhotoMap remaining 15 views initially HOLD due to LAN reachability; the restored final capture on `70d277ce` passed all 15. Root cause of Mac-side read failure unconfirmed; A8 loopback and LAN catalog HTTP 200, both apps healthy. All 42 views now observed across the two SHAs. Do not equate read-only visual measurements with owner interactive acceptance. Owner interactive acceptance remains separate; no full live reimport after hints. [Evidence](checkpoints/2026-12-11-python-live-onboarding.md).

## Python data directory suggestions — 11 December

DEPLOYED_SCOPED. Historical deployed SHA `67db7d6bd89ac5d7f74e64cc534168ebbb476c91`. Initial deployment prefills editable directory paths from reviewed environment bindings ending DIR or DIRECTORY, deduplicated and scoped to the selected release. Ambiguous paths and persistent-working-root paths are not guessed; SQLite parents are already prepared by the host. A8 frontend-only focused QA 5/5 PASS; guarded deployment and real release metadata checks PASS (PhotoMap db/storage, IleStoi none). Both running app process identities preserved. Remaining: browser observation of Python detail/Traffic under the approved Lab scope and owner acceptance. [Evidence](checkpoints/2026-12-11-python-live-onboarding.md).

## Python guest dependency hints — 11 December

DEPLOYED_SCOPED. Guest hints release `f2cb05035f33b7056ac938f5ea5101b1174af556`. Editable hints from pinned direct requirements, restricted to qualified Debian 12 ARM64 wheel prerequisites. IleStoi still uses OpenCV for live WMS/WMTS tile decoding, encoding and optional enhancement; no change to IleStoi source or dependencies. Both pinned previews matched (IleStoi three packages; PhotoMap none); focused QA 9/9 PASS, guarded deployment and unchanged process identities PASS. Remaining: simplify reviewed data directory selection, browser detail observation. [Evidence](checkpoints/2026-12-11-python-live-onboarding.md).

## Python HTTP hints — 11 December

DEPLOYED_SCOPED. HTTP hints release `68ffc47dc07c129a4dd4abb8f54230b5b70ebd96`. Read-only pinned source preview suggests an unambiguous host/port environment pair and literal readiness endpoint. Editable fields, no automatic execution or migration. A8 focused QA 9/9 PASS; actual IleStoi and PhotoMap source previews matched reviewed HTTP settings, frontend suggestions preserved, catalog unchanged. Both applications' process identities preserved. Further work: reviewed data configuration and dependency hints; visual detail observation still pending. [Evidence](checkpoints/2026-12-11-python-live-onboarding.md).

## Python Traffic — 11 December

DEPLOYED_SCOPED. Traffic release `1848fd5e683c8e23a5c0a5cb9c1b6090395e5f5e`. Shared Traffic tab, bounded per-project history retained with project archive, completed LAN-proxy HTTP response metrics; no Python application restart. Focused QA v3 9/9 PASS; guarded deployment and real traffic reads for both test projects PASS. Further onboarding configuration refinement requested; no app removal authorized. [Evidence](checkpoints/2026-12-11-python-live-onboarding.md).

## Real Python onboarding — 11 December

DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE. Onboarding release `709a6d07843a367dee8555bd1e2e6350fb452629`. Actual GitHub import and fresh-data deployment of IleStoi.pl (`http://192.168.0.16:19400/`) and PhotoMap.pl (`http://192.168.0.16:19401/`) passed. Dry run 20/20 negative cases; delayed runit attachment corrected with bounded identity-checked readback (no replay), focused QA 5/5, guarded deployment PASS. Frontend command suggestions from pinned npm manifests/locks passed 9/9 scoped QA and real source preview (PhotoMap `tsc`/`vite`, IleStoi no frontend mapping); second guarded deploy PASS. Both app PIDs unchanged and both LAN health/page GETs 200 after deploy. Read-only Mac live catalog and add-Python observation: 6/6 viewports, API 1/1, zero geometry/JS/request failures. Two earlier catalog rows became absent during the work; cause unconfirmed, no restoration attempted. Keep both test applications running for owner review; interactive live browser acceptance and later archive remain separate. [Exact evidence and limits](checkpoints/2026-12-11-python-live-onboarding.md).

## Current checkpoint — scoped audit repairs (7–9 December)

Accepted and CLOSED_SCOPED. Exact qualified LIVE `4d7ace037339b3d0c6a3c310565498d2ad1e33a3`; 237/237 test files, 1465 PASS, 3 SKIP. [Baseline evidence](QUALITY_GATES.md#final-existing-code-hardening--9-december). Protected services unchanged; one existing mobile Dashboard console error unclassified.

## Current S12 Python Hosting — 10 December, 16:20 CET

DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE. initial deployed `674f5329`;
qualified lab-only source `74329b5015c28d2cdbe083dd28daba428d15ec13`.
[Final release evidence](checkpoints/2026-12-10-python-hosting-release.md) and
[setup plan](PYTHON_HOSTING_PLAN.md).

- 296 Node PASS, 2 SKIP; 18/18 UI files; admin lint/types/build and scoped source QA PASS.
- Fresh dedicated Debian guest `pockethost-python`, PhotoMap and IleStoi PASS with synthetic data.
- Guarded deploy and live API PASS; profile explicitly selected, trusted-lan, protected services unchanged.
- Mac before/after shared views 9/9 each; dedicated Python views 6/6; live LAN GETs 5/5.
- Engineering release complete; actual app import and owner review separate. No real data migration.

## FAST FLOW owner UX feedback — 10 December

F01–F05 deployed: `f699cde` / `709d960`, QA 11/11 and 7/7, guarded deploys PASS; protected services unchanged.

- F01: equal 2×2 native cards; mobile one column.
- F02: dedicated GitHub import at `/hosting/new?source=github`.
- F03: Python Hosting link, exact query-aware navigation exception; baseline unchanged.
- F04–F05: shared catalog rows and project workspace; verified creation opens details.
- F06: remove redundant detail back button; shared overview and in-place loading.
- F07: Settings / Danger zone archives only empty unprovisioned projects into `.retired`, retaining files. Provisioned retirement remains separate. No owner project archived by QA.

F06–F07 deployed `aa6a24c`; QA 11/11, Mac 9/9 + 1/1 GET. F08 deployed `6e98726f1b2962ace31126e076d3fece4a4529fc`; QA 7/7. Draft resumes Source, automatic repository inventory and pinned preview, config leads to Deployments.

F09 `60296d9`: Deploy & Start, verified phases, automatic HTTP check. QA 254/254 files, 827 backend PASS / 3 SKIP, build PASS. [Evidence](QUALITY_GATES.md#10-december-python-onboarding-release). Mac after 9/9 + GET PASS. F10 `983d45c`: header lifecycle/attested metrics; QA 11/11, Mac 9/9 + GET. F11 `02b846d`: Logs/backups, QA 7/7, Mac 9/9 + GET. F12 `bc25890`: Source/Releases, QA 7/7, Mac 9/9 + GET. F13a LIVE `2988823e155d5a88bd83afa02e9bd5b2b8c6a8f3`: archive QA 11/11, Mac 9/9 + GET.

F13b CLOSED_SCOPED / READY_FOR_OWNER_ACCEPTANCE. Exact LIVE `12c7638f5024303f215029f2224765a03f12d5d3`: verified stopped Python projects can be archived with retained project tree, data, releases, unit and logs; port released only after detachment and readback. QA v2 10/11, test-only UI correction v3 3/3 PASS; guarded deployment and catalog read-only observation PASS (3/3 viewports + GET). [Closeout evidence and limits](checkpoints/2026-12-11-python-f13b-closeout.md).

## Reconstructed stabilization map (owner approved, 9 December)

ST-01–04 closed scoped; ST-02R deferred. Original AUD-04/05 D41–54, R01A/B recovered; original audit map incomplete.

### Reconstructed stabilization receipts

[Prior handoff](https://github.com/MichalMatu/PocketHost/blob/f55155506ed3057f275e955b420480be2afbb387/docs/HANDOFF_NEXT_CHAT.md) retains complete prior handoff and evidence links.

### Ordered continuation (new ST identifiers)

Preserve accepted baseline; no new unrelated scope.

### ST-03 / ST-04 closeout — 9 December

65 distinct files passed; prior handoff retains all receipts.

## Final clean baseline and owner acceptance — 9 December

CL-01–07 accepted and closed scoped. [Evidence](QUALITY_GATES.md#final-existing-code-hardening--9-december). Real terminal/SSH browser session, physical reboot, off-device recovery and WAN/endurance remain separate gates.

## Historical checkpoint — U1–U5 and Demo retirement (7 December)

## Historical checkpoint — existing-code stabilization (7 December)

## Historical evidence index

## Current owner acceptance — UX final handoff (7 December)

### Completed scoped UX and evidence

### Architecture and operational boundary

## Final checkpoint — N1–N5 CLOSED_SCOPED / READY_FOR_OWNER_ACCEPTANCE (7 December)

### GitHub and application onboarding — G1/G2 closeout

## Node persistent-data backups — DEPLOYED_SCOPED (backup S12 checkpoint; distinct from Python/PHP sprint S12)

## Historical handoff decision — after S8C UI deployment

## 5 December autonomous continuation — S11 and persistent-data review

## 5 December autonomous continuation — S10B checkpoint

## 5 December autonomous continuation — S10A checkpoint

## 5 December autonomous continuation — S9C / S10 checkpoint

## 5 December autonomous continuation — S9B.1 checkpoint

## 5 December autonomous continuation — S9A checkpoint

## 5 December autonomous continuation — S8 backend checkpoint

## 5 December continuation checkpoint — CF3

## 1D — integration readiness (CLOSED_SCOPED)

## Telemetry performance — CLOSED_SCOPED

## Cross-module MVP functional audit — CLOSED_SCOPED (read-only)

## A1 — Node interrupted-operation recovery (evaluation CLOSED_SCOPED; implementation DEFERRED)

## A3 — terminal stop completion (CLOSED_SCOPED)

## A2 — administrative queue contention (CLOSED_SCOPED; implementation DEFERRED)

## Prior scoped evidence (1A–1C and accepted UX)

## C1 — A8 resource baseline (CLOSED_SCOPED)

## Final polish — owner review baseline

Historical anchors retained; [prior handoff](https://github.com/MichalMatu/PocketHost/blob/f55155506ed3057f275e955b420480be2afbb387/docs/HANDOFF_NEXT_CHAT.md) and [evidence index](checkpoints/README.md) preserve detail.

## Next-session prompt

Read [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [MVP](MVP_EXECUTION_PLAN.md), [UX](UX_EXECUTION_PLAN.md), [FAST FLOW](DEV_ITERATION.md), [transport](LOCAL_AGENT_TERMUX.md) and [Python plan](PYTHON_HOSTING_PLAN.md). Verify fresh main, A8 LIVE/ownership/queue and terminal receipts. F01–F13b closed scoped. Read [F13b closeout](checkpoints/2026-12-11-python-f13b-closeout.md). Owner interactive acceptance remains separate; no further autonomous feature or full release regression without a new scoped request. No competing A8 task, replay of unknown results or unapproved data/public changes.
