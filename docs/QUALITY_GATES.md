---
status: accepted
owner: core
last_reviewed: 2026-12-12
purpose: Current scoped qualification and historical evidence boundaries
---

# Quality gates

**Current:** CF-P03 CLOSED_SCOPED; LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`. CF-P01/CF-P02 remain CLOSED_SCOPED / ACCEPTED. Recovery R01–R05 remains CLOSED_SCOPED. Historical qualifications remain scoped. See [current handoff](HANDOFF_NEXT_CHAT.md).

## 12 December — CF-P03 production readiness

**CLOSED_SCOPED**, not full resilience certification. Exact source `796733384f52cbbc74c137c1bb3589d7b3874296`, runtime LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`; five-file docs-only delta before this checkpoint. Named store uses validated atomic flushed replacement; connector verifies ownership and persists runit enable; `termux-admin-api.ts` restores dispatcher on panel startup; dispatcher resolves exact published hostname and re-attests running target. No automatic DNS changes during restoration. Apex helper accepts empty subdomain; existing `cloudflare-named-api.test.mjs` covers apex; occupied A/AAAA/CNAME/NS records protected. Recovery uses persisted desired state, independent boot/crash opt-ins, boot identity, existing LAN tick, runtime locks, bounded attempts and manual-stop-wins policy; no additional supervisor.

- [First attempt](https://github.com/MichalMatu/local-agent/blob/1a49fc434da277d2887ea1de4fb288c36c5c6421/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p03-readiness-readonly-20261212-v1.json) failed before actual readback: DEV checkout lacked TypeScript for guard. Corrected launcher to the existing QA checkout, no package install or gate bypass.
- [Corrected preflight](https://github.com/MichalMatu/local-agent/blob/86fe5c71f20f4a2247d03bddd34f3e8832c74aaf/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p03-readiness-readonly-20261212-v2.json) produced READ_ONLY_READY, exact owned LIVE/checkout and panel HTTP, protected baseline attested; Named connector running, panel/panel-watch/connector enabled and running; three executable boot scripts, boot ID readable; durable Node publication desired/published. Task terminal failed at historical Quick inventory assertion (0 active Node expected 1), not a failure of the preceding read-only checks.
- [Single targeted diagnostic](https://github.com/MichalMatu/local-agent/blob/b6b80f89e90539ad86efd888844800aaa68b059b/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p03-inventory-diagnostic-20261212-v1.json) terminal done/exit 0; Named Node dispatcher HTTP 200 with exact fixture marker; Static/Python Quick URLs unchanged, Node Quick stopped/no URL, Named Node ready/running, Static/Python Named absent. Owner explicitly confirmed on 12 December that Node Quick was intentionally disabled; the inventory difference is resolved. Four apps (IleStoi.pl, PhotoMap.pl, Orbit, Between) running HTTP 200, recovery restoreOnBoot/restartOnCrash true, desired running, no pending attempt. BizPage detail source-staged with desired running and both options true; Named Node fixture detail source-staged with desired running and both options false; dispatcher actual marker wins as current serving evidence. No automatic reactivation or state mutation.
- Prior CF-P02 8/8 Named QA, restart continuity and R01–R05 Recovery scoped evidence reused. No new suite, test-all, UX changes, build or deployment. New observations are read-only, not reboot/crash test receipts.
- Remaining limitations: actual Android boot permissions/reboot, crash recovery after opt-in and live apex acceptance not certified. Node Quick remains intentionally off; no additional publication or test is required for this scoped closeout. No identified source blocker for target Python services. Migration, DNS changes and physical restart excluded pending separate authorization.

## 12 December — CF-P02 named publication preflight

**CLOSED_SCOPED / ACCEPTED.** Final production LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`; initial Named deployment `aa48be1bb56ca04c32d0eddd99820f1d0b92066d`, Lab-only descendant `19962e489edccaf68f613cddc02c5a752ba0643d`. Earlier preflight and failed intermediate checks superseded; [historical register](https://github.com/MichalMatu/PocketHost/blob/40c27aac4eaa1339a962a25cc14b1dadbdb3f61a/docs/QUALITY_GATES.md).

- [Types/structure](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-types-20261212-v4.json) 6/6 PASS at `c82c5f76`; [functional QA](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-functional-qa-20261212-v2.json) 5/5 PASS at `3d2efb46`; [Named QA](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-named-feature-qa-20261212-v1.json) 8/8 PASS at exact LIVE. Focused checks, not full regression; admin lint deferred.
- [Guarded deploy](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-guarded-deploy-20261212-v1.json) PASS: UX-LOCK 209 paths, exact LIVE, protected services unchanged, Python process identities unchanged; 3/3 preexisting Quick identities and URLs unchanged.
- [Before](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-before-20261212-v1.json), [after](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-after-20261212-v1.json) 15 views each; delayed read 3/3 PASS, 0 px movement. Six new 1px input observations resolved by [DOM diagnostic](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-precise-dom-20261212-v2.json): fixed/clip/inset(50%), aria-hidden, tabindex -1, no focus/hit. [Lab QA](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-lab-hidden-input-qa-20261212-v2.json) 6/6 PASS and [two-screen recheck](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-hidden-input-recheck-20261212-v2.json) 6/6 PASS, zero small controls, overlap, overflow or JS/request errors on affected Static/Python views. No UI/CSS changes or redeploy.
- [Read-only admission](https://github.com/MichalMatu/local-agent/blob/da4ba20024e3755709c99bf1ec9cf4a5e228485e/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-hostname-admission-20261212-v1.json) PASS: LIVE healthy, three proposed cf-test-static/node/python.wreckscanner.pl names have zero exact DNS records; zone/DNS/tunnel reads PASS. Owner approved real test. [Real smoke](https://github.com/MichalMatu/local-agent/blob/e91711f92584da85bf38a2da4b5ea0fc55aec9db/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-real-named-smoke-20261212-v3.json): all three local HTTP markers PASS; Static Named publish refused (HTTP 409, cloudflare-permission-denied; upstream HTTP status not captured). [Post-refusal readback](https://github.com/MichalMatu/local-agent/blob/e91711f92584da85bf38a2da4b5ea0fc55aec9db/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-permission-refusal-readback-20261212-v1.json) PASS: zero remote owned tunnel and zero exact test DNS records; only local reserved tunnel name with null ID, empty publication list. Three existing Quick identities/URLs and protected Python processes preserved. Owner later corrected token permissions and manually verified three distinct HTTPS markers (Static, Node, Python at cf-test-node1.wreckscanner.pl); reported success after independent Static unpublish/republish instructions. Manual owner acceptance for three real HTTPS markers and independent Static unpublish/republish; no automated three-runtime public smoke PASS claimed.

- Final [focused UX QA](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-qa-20261212-v3.json): exact `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`, format, admin incremental typecheck and UI category PASS, three selected test files (Named Public access, Static Public access, Node client). Earlier code budgets/browser boundary PASS; admin lint and wider mapped tests deferred.
- Final [remote readback](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-remote-readback-20261212-v1.json): owner intentionally stopped Static/Python Named, zero exact DNS records/routes for both, one matching owned Node record and route. [guarded UX deployment](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf-p02-ux-guarded-deploy-20261212-v2.json) PASS: UX-LOCK 210 paths, exact LIVE and panel HTTP verified, Node external HTTPS fixture marker PASS before and after, three Quick URLs/identities unchanged, same Named tunnel/publication/DNS identity, both protected Python apps unchanged in release/port/PID/start ticks and health. No new public writes during rollout.
- Final [Static Test Lab](https://github.com/MichalMatu/local-agent/blob/d4c6234ffaaccce22114a11f552ad83938cac572/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf-p02-ux-after-static-20261212-v1.json): Static synthetic fixture, 3/3 views (390/768/1440) PASS; zero overflow, overlap, unlabeled or small controls, JS/console/request errors, no blocked/canceled requests. Existing Lab admission limits prevent final Node/Python recapture after enlarged catalogs; not counted as PASS. Owner accepted final UX and requested closure on 12 December. Automatic ongoing HTTPS status re-verification, expanded Lab admission, full regression, reboot/crash/endurance remain deferred. No full release certification.

## 12 December — CF-P01 temporary HTTPS parity

**CLOSED_SCOPED / ACCEPTED.** Exact production LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`; Test Lab only descendant `536bcf09b16a0cd6aac6d191744f3dd019b2e609`. Static/Node/Python share the existing Quick Tunnel worker, kind-aware admission and Public access panel/hook; Python uses the existing HTTP origin transport. Services → Cloudflare includes all three. No new supervisor, persistence migration, Named Tunnel or DNS changes.

- [A8 focused QA](https://github.com/MichalMatu/local-agent/commit/a8ae7fba785a52315a246f1dc531bf8f1c3ffd3a): exact production SHA, 19/19 checks PASS (syntax, format, structure, boundaries, both lints/types, nine backend and three UI test files). 29 other mapped files deferred; no full regression or standalone build certification.
- [Guarded deployment](https://github.com/MichalMatu/local-agent/commit/2f799f52ed72104f711b63165ad2ca9ba19010d0): UX-LOCK 208 paths PASS, exact LIVE/checkout and panel HTTP verified, protected services unchanged. Both Python apps retained releases, ports, PID/start ticks, LAN root/health HTTP 200. Publication inventories HTTP 200, zero sessions in each runtime, Node/Python enabled, limit eight per kind; exact Python detail GET 200/stopped/identity match. No publication POST or WAN operation.
- [Before](https://github.com/MichalMatu/local-agent/commit/3847ecb66d2730aa6e7f3d5dcc93d229531b4cf8) and [after](https://github.com/MichalMatu/local-agent/commit/71acaad3750e10c290c78d6fb9f3c19931f8483c): 12/12 matching observations each at 390/768/1440, Cloudflare, Static/Node Public access, Python Overview. Zero new overflow/overlap, unlabeled/small controls, JS/console/failed/blocked requests. Two existing small controls on Cloudflare unchanged, two canceled requests per run set. Loading observations recorded; single samples do not certify latency or all delayed-read transitions.
- [Lab QA](https://github.com/MichalMatu/local-agent/commit/1413e79f44d8f2c026d4210e2fa3478a24cf60eb): first task rejected before execution for transport budget; corrected task 4/4 PASS, no deploy. [Python Public access](https://github.com/MichalMatu/local-agent/commit/e0f09c0c626fec6bd6bb501f1de54d4fa369cf6b): 3/3 views, no measured geometry/control/request/JS/console errors. Total 27 observed views, not interactive live publish/unpublish acceptance. Screenshots remain local.

Real HTTPS acceptance (owner-authorized disposable fixtures):

- [Static first attempt](https://github.com/MichalMatu/local-agent/commit/03f40bcc8a4cd1c28a60f37e8e906f02a75d6d20): local HTTP PASS, external probe timed out, fixture cleanup PASS. [Read-only diagnostic](https://github.com/MichalMatu/local-agent/commit/b45588df691d0527bd9a0acf0758a382187bf23e): zero active sessions, prior fixture stopped, general DNS/TLS reachable.
- [Static discriminating test](https://github.com/MichalMatu/local-agent/commit/0b5ef6b3d190e1e184bb04298ba8c56795bc334a): system DNS ENOTFOUND for newly assigned address; verified TLS with DNS IPv4 fallback returned HTTP 200 and exact synthetic marker match. Overview identity correct, unpublish HTTP 530 without marker, fixture removed, catalog/inventory restored, pre/post protected service preflight PASS. No product change required.
- Node.js and Python: owner confirmed successful manual acceptance on 12 December ("wszystko dziala prawidlowo") following the requested publish/HTTPS/unpublish checklist. Automated Node task submission blocked by connector; no automated Node/Python external HTTPS receipts or measured marker/status codes claimed.

[Final read-only inventory/protected-service check](https://github.com/MichalMatu/local-agent/commit/817eac5cf31f76a81bc563d8862e5639604d660c) PASS: three active publications intentionally retained by owner. CF-P02 preflight additionally recorded their individual identities and URLs. This is not a new real-session continuity qualification across a CF-P02 deployment.

Historical evidence and full receipts: [immutable 12 December register](https://github.com/MichalMatu/PocketHost/blob/0a16f1f7176e51b1c51ad545d85ca0cdc7ec972d/docs/QUALITY_GATES.md).

## 12 December — Recovery MVP closeout

R01–R05 CLOSED_SCOPED. Exact LIVE `d62dc05b`; protected services unchanged, four running workloads verified, five recovery opt-ins, no pending attempt. Physical reboot/crash after opt-in not exercised.

## 10 December Python onboarding release

254/254 test files, backend 827 PASS / 3 SKIP, coverage above threshold; guarded rollout PASS.

## F10–F12 scoped UX qualification

F10–F13b scoped QA/deploy/Lab evidence and limitations retained in immutable register.

## 9 December final release qualification

237 files, 1465 PASS / 3 SKIP; guarded deploy PASS.

## Final existing-code hardening — 9 December

Exact `4d7ace037339b3d0c6a3c310565498d2ad1e33a3`; 237/237 files, 1465 PASS / 3 SKIP, scoped deploy PASS; owner accepted CL-06/07.

## Sprint 4 closure — layered QA

Historical scoped evidence retained in the immutable register.

## Sprint 5 closure — Traffic Analytics

Historical scoped evidence retained in the immutable register.

## Engineering constraints

New production files: 24 KiB / 700 lines; test files: 32 KiB / 1200 lines; pinned oversized files must not grow. A8-only QA and exact SHA; no privileged host imports in browser; deployment is not QA.

## Sprint 6 closure — SQLite Studio

Historical scoped evidence retained in the immutable register.

## Sprint 7 closure — Application Starters

Historical scoped evidence retained in the immutable register.

## CF1 scoped QA and DEV deployment

Historical scoped evidence retained in the immutable register.

## CF1 UX closeout — 2026-11-25

Historical scoped evidence retained in the immutable register.
