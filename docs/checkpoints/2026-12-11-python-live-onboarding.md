---
status: active
owner: core
last_reviewed: 2026-12-11
purpose: Real Python onboarding and delayed supervisor readback qualification
---

# Real Python onboarding — 11 December 2026

**DEPLOYED_SCOPED / READY_FOR_OWNER_ACCEPTANCE.** Exact qualified and deployed code: `709a6d07843a367dee8555bd1e2e6350fb452629`. Both owner-requested real test applications remain running in the private LAN; do not archive them until the owner requests it.

## Evidence

All execution was through the paired Samsung A8 Local Agent. Immutable task receipts are in `MichalMatu/local-agent:agent-control` under `.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/`.

| Receipt (task ID)                                              | Outcome                                                                                                                                                    |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pockethost-a8-python-onboarding-dry-20261211-v1                | Both actual GitHub previews PASS, 20 negative configuration cases PASS, invalid commit refused, inventory unchanged                                        |
| pockethost-a8-python-onboarding-ilestoi-20261211-v1            | Real import, dependency preparation, provision, start, readiness, HTML/JS/CSS PASS                                                                         |
| pockethost-a8-python-onboarding-photomap-20261211-v1           | Real import and frontend build PASS; provision returned selected release but initial supervisor readback stayed unknown                                    |
| pockethost-a8-python-photomap-provision-diagnostic-20261211-v1 | Exact selected release, registered unit, stopped runit, no marker, free port verified without mutations                                                    |
| pockethost-a8-python-photomap-start-20261211-v1                | Exact existing release started once; both LAN pages and health HTTP 200; PhotoMap JS/CSS assets HTTP 200                                                   |
| pockethost-a8-python-onboarding-runit-qa-20261211-v2           | 5/5 focused checks PASS: format, admin lint, types, code budgets, Python UI interaction                                                                    |
| pockethost-a8-python-onboarding-catalog-drift-20261211-v1      | Both target projects verified active and ready; two earlier catalog rows absent, cause unconfirmed                                                         |
| pockethost-a8-python-onboarding-runit-deploy-20261211-v2       | Guarded deployment PASS; exact live SHA and protected services verified; both application PIDs and start ticks unchanged, HTTP and health 200 before/after |

The initial QA invocation was rejected for an invalid flag and executed no tests. The first deployment invocation stopped before any deployment because the catalog size changed from four to two. Read-only diagnosis confirmed both intended targets remained unchanged; the second deployment used that verified two-project inventory. No restoration or deletion was performed by this work.

## Real applications

| Application | Pinned source commit                       | Private LAN                  | Runtime identity                                                                |
| ----------- | ------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------- |
| IleStoi.pl  | `ea1b300351d6519ba387d08cb22d6aea2b204d2c` | `http://192.168.0.16:19400/` | `python-0e059b0fe4224f9ca4eb5cca747aab10`, `r-e0da7d0cf92a4ea48f7f23dd8961d5bb` |
| PhotoMap.pl | `d7c46ba6bd6a6c6677e7c5a90ca1cd3ff8f6413f` | `http://192.168.0.16:19401/` | `python-2bdc4df7d3b84915b5228a7e88bdcf20`, `r-b89e2a17495446a5a298fb90f512e5d8` |

Both use fresh test data, separate owned releases and ports; no production DB migration, WAN publication or DNS change. IleStoi requires reviewed native guest packages, custom host/port variables, readiness path, initialization and persistent working-root paths. PhotoMap requires reviewed npm build command mapping, custom HTTP variables, SQLite/data bindings and environment configuration. Never guess secrets, execute arbitrary package scripts or hardcode application-specific configuration in generic hosting.

## Scoped correction

The prior first-deployment client only repeated eight 250 ms readbacks of a newly provisioned unit. Real PhotoMap exceeded that window, although the later read-only probe confirmed safe stopped ownership. The deployed fix permits up to 30 readbacks with 500 ms intervals and a 15-second monotonic admission window; a catalog request retains its existing independent timeout. Identity, name, creation time, candidate, active release and port must remain exact. No provisioning POST is replayed. A changed or unresolved observation still stops the flow. Tests cover delayed attachment, changed identity and timeout, and verify only one provisioning mutation.

## Frontend command suggestion refinement

Code `77646fb14cbbfad91f99aea1c30800e94e37189a`, formatting correction and qualified LIVE `709a6d07843a367dee8555bd1e2e6350fb452629`. For an unambiguous supported build script, including nested `npm run` steps, infer required command-to-package mappings from the pinned frontend manifest and bounded verified npm lockfile. Unsupported, ambiguous or cyclic scripts do not receive guessed mappings. Suggestions are editable; editing the frontend directory or build script clears stale suggestions. Existing explicit configuration review and installation/build gates are unchanged.

- `pockethost-a8-python-frontend-command-suggestion-qa-20261211-v1`: formatting failure in two files; structural and lint checks passed.
- `pockethost-a8-python-frontend-command-suggestion-qa-20261211-v2`: 9/9 focused checks PASS, including backend preview tests and UI staging.
- `pockethost-a8-python-frontend-command-suggestion-deploy-20261211-v1`: guarded deployment PASS at 12:27 UTC; both live application identities, PID/start ticks, LAN pages and health HTTP 200 unchanged. Actual pinned PhotoMap preview supplied `tsc=typescript` and `vite=vite`; IleStoi supplied null. Both preview operations preserved the catalog.

## Read-only populated catalog observation

`pockethost-mac-python-live-onboarding-catalog-20261211-v1` completed 12:34:34 UTC. Exact tool/live SHA `709a6d07843a367dee8555bd1e2e6350fb452629`; test-lab run `1796992450923-709a6d07`. Python catalog and add-Python route rendered and captured at mobile, tablet and desktop (6/6); catalog API 200, valid JSON and expected shape (1/1). Zero recorded overflow, tab overlap, unlabeled or undersized controls, JavaScript/console errors, failed/blocked/canceled requests. This is read-only browser observation, not an interactive live import or application feature test. Screenshots remain local to the Mac lab.

## Acceptance boundary

Real API onboarding and LAN HTTP/asset checks passed; this is not a full end-to-end interactive browser acceptance of the live onboarding form or either application's features. Owner visual review is pending. Application-specific configuration remains explicitly reviewed; frontend command suggestions are now qualified, while custom HTTP settings, native packages, initialization, secrets and persistent data remain manually reviewed. No broader automatic configuration inference is certified. Keep both projects running for owner review. Archive only after explicit request and exact stopped ownership verification. No unrelated feature scope or repeated full regression.

## Python Traffic refinement

Owner confirmed both test apps work and requested Traffic parity and easier onboarding. Exact LIVE `1848fd5e683c8e23a5c0a5cb9c1b6090395e5f5e`; implementation `df47f5549f9d682efffb96129449dc1bb5630c10` followed by typed-boundary correction. Reuses existing shared Traffic panel and bounded recorder, per-project private snapshot retained with archive. Only admitted completed LAN proxy responses counted; no direct loopback traffic, retrospective reconstruction or Python application instrumentation. Latency begins after runtime admission. RPS refers to gateway session and is freshness-limited. No public routing changes.

- `pockethost-a8-python-traffic-qa-20261211-v1`: invalid timeout, no tests.
- `pockethost-a8-python-traffic-qa-20261211-v2`: six checks passed, admin typecheck failed on JS observer import; backend/UI tests skipped.
- `pockethost-a8-python-traffic-qa-20261211-v3`: 9/9 focused gates PASS, eight backend files and two UI files including existing Node/Static collector/API regressions. Unrelated mapped tests deferred.
- `pockethost-a8-python-traffic-deploy-20261211-v1`: 13:05:11 UTC, exit 0. UX-LOCK 201 paths PASS, guarded deployment and protected services unchanged. Both test apps' release, port, PID and start ticks preserved; root and health HTTP 200. Actual IleStoi traffic: 3 requests, 229565 bytes, 3 latency samples. Actual PhotoMap traffic: 3 requests, 6805 bytes, 3 latency samples. Both current=true, 7d LAN API 200 and same request count. Traffic history starts at collection, not before deployment.

Status: DEPLOYED_SCOPED. Browser observation of the new Traffic tab is separate; further generic configuration improvements are requested. Preserve both running test applications.

## HTTP configuration suggestions

DEPLOYED_SCOPED. Exact current LIVE `68ffc47dc07c129a4dd4abb8f54230b5b70ebd96`. Implementation `a67426452b0113c834b013f26e11e9e3816040ba`, followed by formatting. Bounded verified blobs of selected entrypoint and conventional config/route files, literal assignment and route hints only, unique matching HOST/PORT prefix and unique readiness (preferred over general health). No execution, no secrets or values returned. Manual defaults remain when ambiguous; editable hints are reset on entrypoint change if still unedited. This does not prove runtime behavior for arbitrary Python code.

- `pockethost-a8-python-http-hints-qa-20261211-v1`: 13:18:59 UTC, exit 0, 9/9 focused gates PASS (code budgets, source fixture, Python interaction tests; unrelated mapped tests deferred).
- `pockethost-a8-python-http-hints-deploy-20261211-v1`: 13:22:51 UTC, exit 0. UX-LOCK 201 paths PASS. Protected services unchanged; both existing app releases, ports, PID/start ticks unchanged, root/health HTTP 200. Exact pinned IleStoi preview returned WRECKSCANNER_HOST, WRECKSCANNER_PORT, /api/health/ready; PhotoMap returned PHOTOMAP_SERVER_HOST, PHOTOMAP_SERVER_PORT, /health plus tsc/typescript and vite/vite. Catalog before/after identical, no mutation. No full interactive live import rerun. Keep both apps running.

## Guest package suggestions

DEPLOYED_SCOPED. Current LIVE `f2cb05035f33b7056ac938f5ea5101b1174af556`. Bounded verified requirements blob read, exact unconditional OpenCV 5.0.0.93 pin only, editable Debian 12 ARM64 hints libxcb1/libgl1/libglib2.0-0. No generalized dependency resolver or install during preview. User queried whether OpenCV is stale; exact IleStoi main `ea1b300351d6519ba387d08cb22d6aea2b204d2c` still uses it in app/http/wms_proxy.py (decode/PNG encode even with enhancement disabled) and core/enhancement.py (optional CLAHE/levels/color filter), with UI controls in web/app/settings.js. Keep dependencies unchanged; headless replacement is unqualified.

- QA v1 and v2 failed the single-file format gate; tests not executed. Read-only formatter diagnostic v1 rejected timeout, v2/v3 failed shell wrapper invocation, v4 printed exact pinned Node Prettier output. No live mutation in diagnostics.
- `pockethost-a8-python-guest-package-hints-qa-20261211-v3`: 13:53:32 UTC, exit 0, 9/9 focused gates PASS (code budgets, source fixture, two Python UI files). Unrelated mapped tests deferred.
- `pockethost-a8-python-guest-package-hints-deploy-20261211-v1`: 13:58:53 UTC, exit 0, UX-LOCK 202 paths PASS, exact LIVE target confirmed, protected services unchanged. Both apps remained same release/port/PID/start ticks and root/health HTTP 200. Actual IleStoi preview gave all three guest libraries; PhotoMap gave none. Prior HTTP and frontend hints still correct; catalog unchanged. Preserve both running apps.

## Reviewed data directory suggestions

DEPLOYED_SCOPED. Exact LIVE `67db7d6bd89ac5d7f74e64cc534168ebbb476c91`. Initial deployment form consumes validated optional release data metadata, prefills unique path bindings with directory-named environment variables (DIR/DIRECTORY suffix), and keeps manual edits for the selected release. No automatic guesses for fixed-relative layout or arbitrary file bindings; SQLite parents are already handled by backend. No backend provisioning or data semantics changed.

- `pockethost-a8-python-data-directories-qa-20261211-v1`: HOLD before tests because approved scope included unmapped structure/boundaries categories for frontend-only changes.
- `pockethost-a8-python-data-directories-qa-20261211-v2`: 14:13:10 UTC, exit 0, mapped 5/5 focused checks PASS (format, admin lint/types, code budget, two UI files). Unrelated mapped tests deferred.
- `pockethost-a8-python-data-directories-deploy-20261211-v1`: 14:18:05 UTC, exit 0, UX-LOCK 204 paths PASS, guarded refresh, exact LIVE target and protected services attested unchanged. Both apps remained same release/port/PID/start ticks; root/health HTTP 200. Actual read-only release metadata confirms PhotoMap db/storage and IleStoi persistent-working-root no suggestions. No live reimport or new project mutation.

## Populated Python detail observation — scoped closeout

Tool source `f95c13f59026c463f310cd4475cedd40a59d691e`, independently attested LIVE `67db7d6bd89ac5d7f74e64cc534168ebbb476c91`. A8 `pockethost-a8-python-detail-lab-qa-20261211-v1` at 14:26:10 UTC: format, structure, lint, focused route tests 4/4 PASS; no deployment. Fixed seven Python detail aliases; explicit two-entry trusted-LAN inventory slot, no arbitrary IDs or writes.

- Mac `pockethost-mac-python-detail-lab-20261211-slot1-v1`, 14:31:01 UTC: OBSERVED, IleStoi 21/21 views, API 200 and expected JSON shape, zero geometry/control/JS/console/failed or blocked request findings; one canceled request. Local capture run 1796999398371-67db7d6b.
- Mac `pockethost-mac-python-detail-lab-20261211-slot2-v1`, 14:35:20 UTC: REVIEW, PhotoMap Overview/Source 6/6 views clean; other 15 unrendered, nine failed requests, final catalog API unavailable. Local run 1796999570086-67db7d6b.
- A8 `pockethost-a8-python-final-lan-diagnostic-20261211-v1`, 14:39:54 UTC: PASS, exact LIVE, clean QA/DEV, protected services attested, both apps root and readiness HTTP 200, original release/port/PID/start ticks preserved; A8 LAN panel catalog HTTP 200, count 2.
- Mac `pockethost-mac-python-detail-lab-20261211-slot2-v2`, 14:42:09 UTC: REVIEW, only remaining 15 views attempted, no catalog response, all unrendered, zero browser requests after unresolved inventory. Local run 1797000126759-67db7d6b. No repeated blind retry.

Final status: DEPLOYED_SCOPED / VISUAL_ACCEPTANCE_HOLD. Total 27/42 views qualified. Mac LAN/API read failure root cause not established; not evidence of a layout defect. Owner must confirm Mac access to the private-LAN panel before remaining observation. Full interactive acceptance and reimport after latest hints not performed. Preserve both running apps. No service changes, image transfers or new project mutations.

## Final LAN diagnostic and clean handoff

User reported that panel and both app URLs were unavailable from MacBook and that reconnect/restart did not restore access. A8 task `pockethost-a8-panel-unreachable-diagnostic-20261211-v1` at 14:46:55 UTC and `pockethost-a8-post-reboot-lan-diagnostic-20261211-v1` at 14:59:04 UTC verified the same private IPv4 192.168.0.16 and expected local LAN panel/catalog and application readiness HTTP 200. Protected services attested, no changes or restart by agent. Both application PID/start ticks unchanged, so do not claim independent reboot qualification. Local A8 HTTP success is not external Mac reachability. No root cause established.

Final gated Mac task `pockethost-mac-python-final-reachability-gated-20261211-v1`, control commit `b4d377abcf8b477ed33d9f1564c07b63147a1ea9`: published, terminal result not yet observed. Only attempt outstanding 15 PhotoMap views after exact catalog GET succeeds. If preflight fails, stop and retain scoped HOLD. No new feature or deployment. Current implementation complete; remaining visual evidence and owner acceptance must not be represented as PASS without receipts.

## Owner reboot — recovery gap (supersedes prior LAN HOLD)

Mac gated task `pockethost-mac-python-final-reachability-gated-20261211-v1` terminal at 15:00:54 UTC: HOLD, URLError timeout before capture. Owner subsequently confirmed full A8 reboot, Termux opened, and panel accessible again. A8 post-reboot readback at 15:23:18 UTC: local catalog 200, no private IPv4 observed, both Python apps unknown and loopback readiness refused. Wi-Fi restored readback at 15:28:27 UTC: IP 192.168.0.16, local and LAN panel/catalog 200; both apps unknown, readiness HTTP 503 at LAN. The paired A8 lifecycle diagnostic at 15:29:56 UTC verified both Python-owned units, stored running phase with matching config digest, old child/launcher PIDs absent, runit down, down marker and stale session marker present; no switch/archive intent. No corrective writes or process starts performed. Owner screenshots show retained Python release, Node synthetic project stopped and Static Orbit/Between stopped. No evidence that Node/Static were intended running immediately before reboot.

Owner requests shared recovery/autostart options, state detection and fault tolerance. New priority scope [Recovery & Autostart](../MVP_EXECUTION_PLAN.md#hosting-recovery--autostart); prior Python feature implementation deployed, but visual and physical recovery acceptance remain open. No claims of new feature implementation.

## Manual recovery closeout — 16:08:27 UTC

DEPLOYED_SCOPED: `70d277ce5b91f96fa6a23f019069d991d565446a`. Exact A8 task `pockethost-a8-python-recover-start-qa-20261211-v4` completed 16:03:12 UTC with 9/9 focused checks PASS (format, structure, boundaries, both lints/types, backend and UI suites). Earlier QA failures were formatting, code size and unused imports; test extraction and Lab API helper extraction resolved them without raising budgets. Deployment/recovery receipt `pockethost-a8-python-recover-start-deploy-20261211-v1` at 16:08:27 UTC: UX Lock 205 paths PASS, guarded deployment PASS, exact LIVE/checkout and protected services attested. Both exact last-good projects moved from unknown to running via one reviewed recovery POST each (HTTP 200). IleStoi: port 19400, PID 18545, ticks 288923; PhotoMap: port 19401, PID 18624, ticks 290103. Both same releases, LAN HTML and readiness HTTP 200. No reimport or data migration. Recovery refuses ambiguous process/group, occupied port or release evidence; not a general automatic reboot policy. No further physical reboot or crash test performed. Remaining R02–R05 and 15 Mac visual views; no claim of full regression or owner acceptance.

## Final read-only visual observations — 16:13:37 UTC

Mac receipt `pockethost-mac-python-restored-final-views-20261211-v1`: OBSERVED, tool `f95c13f59026c463f310cd4475cedd40a59d691e`, LIVE `70d277ce5b91f96fa6a23f019069d991d565446a`, exact restored two-project private LAN catalog preflight PASS. PhotoMap Deployments, Logs, Traffic, Backups and Settings at mobile/tablet/desktop: 15/15 rendered and captured; zero overflow, tab overlap, unlabeled or small controls, JS/console errors, failed or blocked requests. Python GET 200, JSON/shape valid; one canceled request. Run `1797005575684-70d277ce`, screenshots retained locally. Cumulative 42/42 views across prior and current deployed SHA; not a single-SHA full visual rerun, not interactive owner acceptance. Manual Python recovery and onboarding visual observation closed scoped. Cross-runtime automatic recovery still open.
