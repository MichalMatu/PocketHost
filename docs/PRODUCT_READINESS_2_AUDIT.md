---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Frozen PR2 evidence and findings register; not a current work order
---

# Product Readiness 2.0 — audit register

**Frozen after owner cutline 23 December, 23:43 CET.** Retained findings and prior labels below are evidence, not current assignments. The two-service migration and Cloudflare cleanup are closed; await new owner scope via [Resume here](NEXT_STEPS.md#resume-here).

Only [Resume here](NEXT_STEPS.md#resume-here) orders execution. [Handoff](HANDOFF_NEXT_CHAT.md) owns live state and [follow-ups](VALIDATION_FOLLOWUPS.md#blocked-work) owns external prerequisites. Severity: P0 critical integrity/ownership/data/release break; P1 material functional, UX, maintainability or quality-gate defect; P2 lower value or candidate requiring concrete proof. Do not equate an observation, size or unmeasured gap with a confirmed defect.

## A0 · exact 22 December baseline

Private A8 LIVE and registered clean QA both `27cd5d13971b06e568cb2c5f5e66c02cf93cd965`; owner process identity verified, no runtime/source mutations. Existing static gate outcomes: structure PASS, module boundaries PASS, documentation FAIL, code budgets FAIL. Original UX-LOCK 375 PASS, Node/Python recovery UI and types from scoped M3 qualification are reused, not repeated. Public main is separate and not a runtime source baseline.

| Source group (tracked code extensions only) | Files | Bytes |
| --- | ---: | ---: |
| Admin UI | 337 | 1,752,754 |
| API bridges | 23 | 161,337 |
| Host module | 199 | 1,472,821 |
| Other registered modules | 6 | 13,659 |
| Shared contracts | 20 | 65,559 |
| Tests (UI and backend) | 365 | 2,651,837 |
| Quality scripts | 14 | 78,189 |

Host contains 199 of 205 measured registered module code files (97.1%). Largest host files include `termux-service-admin.ts` (103,813 B), `node-runit-host.ts` (48,436 B), `node-project-host.ts` (31,387 B); largest API bridge `node-project-api.ts` (24,392 B). These are candidates for traced responsibility review, not proof of defects or instructions to split by size. Top-level route grouping in the inventory was not valid; derive actual route map in A1. Exact private receipts retained; no private transport identifiers in this public report.

## Verified findings

| ID | Priority / state | Evidence | Minimal correction and acceptance |
| --- | --- | --- | --- |
| PR2-01 | P1 / CLOSED SCOPED | Exact A8 code-budget gate fails `apps/admin/src/app/projects/state/use-node-project-controller.ts`, max 350 lines. Recent Start recovery code added behavior; no runtime malfunction inferred. | Inspect exact responsibilities and diff, extract only a coherent state/action helper if required, preserve behavior/ownership and original cap; rerun gate and owning mapped Node tests. |
| PR2-02 | P1 / CLOSED SCOPED | Exact A8 documentation gate FAIL: `docs/HANDOFF_NEXT_CHAT.md` 7,156 B > 6,144 B. Public main before PR2 contains handoff 50602 B and AGENTS 9943 B > configured 6,144/9,216 limits. Private and public documentation differ. | Compact hot-path docs, retain immutable historical links, preserve current live/queue/permissions and unresolved scope; validate indexes, links, gate budgets on the relevant exact source. No restart for docs only. |
| PR2-03 | P1 / CLOSED SCOPED | Public `MODULES.md` still reports 70 of 77 source/declaration files in host from 24 November; A8 measured 199/205 using stated code extensions. Counts across branches/scopes are not directly interchangeable, and doc is not a current exact-source inventory. | Establish same counting rule and exact source reference for implementation map, correct stale current claims and ownership/QA pointers; no artificial modules or file moves merely to improve counts. |
| PR2-04 | P1 / CLOSED SCOPED | Public navigation map dated 9 Dec claims Monitoring sidebar, Services→Runit, four Termux sections, no GitHub and /deployments redirect. Current public navigation/routes/workspace definitions show Dashboard only in Overview, Services→Cloudflare, GitHub, nine Termux sections, and lazy /deployments page. | Reconcile source-derived actual map including exact A8 route/readback, update canonical doc, preserve legacy redirects and accepted sidebar. Do not remove routes merely to match old documentation. |
| PR2-05 | P1 / CLOSED SCOPED | Existing captured metadata: 14 visible text anchors in Static catalog at every width, height 16 px (width 35–120 px); no clipped inputs. Exact A8 shared `HostingCatalogLinks` renders inline un-sized anchors/RouterLink and is consumed by Static, Node and Python catalogs. Zero small-control diagnoses in sampled Node/Python views does not prove their populated link target sizes. | Fix the common component using native accessible control/link sizing and stable row geometry, not separate runtime styles. Preserve verified URLs, status and text; verify populated links across runtimes and touch geometry on the exact build. |

## A1 · rendered browser baseline (read-only)

Existing approved Mac Lab tool `83d722f9` selected temporarily, independently attested A8 LIVE `27cd5d13`; isolated original tool checkout restored. Private LAN only and no saved session, no browser writes. 24/24 renders at 390/768/1440 viewport widths. Zero JS errors, failed same-origin requests, horizontal overflow, overlap or unlabeled controls in the sampled settled views. Sites, Node and Python APIs HTTP 200 with valid shapes. No actual user mutations or screenshot transfer. This is measured settled geometry, not broad interaction or signed-in remote proof.

| Fixed route | Navigation readiness (ms, shared across 3 viewport captures) | Small controls per view |
| --- | ---: | ---: |
| Dashboard | 3,944 | 0 |
| Add project | 700 | 0 |
| Static catalog | 1,217 | 14 |
| Node catalog | 1,698 | 0 |
| Python catalog | 58 | 0 |
| Add website | 7,416 | 0 |
| Add application | 8,187 | 0 |
| Add Python | 8,022 | 0 |

Existing exact report metadata (no recapture) establishes that all 14 Static samples are visible text anchors 16 px high, not clipped inputs; widths 35–120 px. Exact A8 source shows `HostingCatalogLinks` shared by all runtimes (PR2-05). Creation route readies 7–8 s are **Lab document-fallback including the unsuccessful SPA route selection wait**, not real user-action latency. Fresh document observation elapsed 3.435–4.242 s including the fixed settle period, with root fallback visible approximately 1–1.65 s. Dashboard document root fallback observed 1.301–3.658 s; Python catalog shell readiness 58 ms while its hosting skeleton remained until ~1.101 s. Do not equate shell readiness with data complete or optimize a Lab fallback as a product defect. An actual click-through/client timing is still a separate measurement. The exact A8 route registry confirms PR2-04 navigation doc drift: nine Termux sections, actual GitHub route/sidebar, Services points Cloudflare, and /deployments is a direct page. 43 route entries including redirects, children and wildcard; not 43 distinct screens. Source app categories include 80 projects, 62 Termux, 28 sites, 19 hosting, 12 security code files.

## A2 · architecture scan and shared code trace

A read-only TypeScript AST analysis of exact A8 source (584 tracked code files across src/browser/API; runtime relative/alias imports and literal dynamic imports, excluding type-only) resolved 1,735 edges, 281 type-only imports excluded, no computed imports, 1 unresolved relative/alias target and **zero multi-file strongly connected components** across the resolved graph. This is not exhaustive bundler/runtime proof, and the unresolved target is not automatically a defect. Top host function spans: `createPanelAuthBoundary` 286 lines; `createPythonProjectHttpApi` 280 (nested handle 268), `restoreProvisionedNodeArchive` 165. Size alone does not justify a rewrite. Structure/boundaries already PASS. Targeted Node controller trace confirms 353 physical lines versus 350 policy, and duplicated unconfirmed-Start wording in catch/reply mismatch inside runtime action. Prefer narrowly reusing one error message selector in existing pure receipt helper to reduce controller size while preserving distinct publication/refusal/recovery messages and exact tests. Do not alter auth or other large hosts merely due to size.

The existing shared catalog access component has Static, Node and Python call sites; inspect the common link hit areas as one fix, not three. A targeted exact A8 Lab layout detector QA passed 7/7 checks, including visible vs clipped input and associated checkbox labels; prior qualified 16 Dec route/readiness checks cover matching tool source. The exact current tool tree matched the approved A8 tree. No panel deployment or repeat of prior views.

## A1 continued · management and service routes

- 30/30 rendered settled views across nine Termux sections and Security at 390/768/1440. No geometry, labels, JS or request failures; host/network GET 200 valid shapes. Document Packages 4.532 s; nine SPA shell readiness values 120–639 ms, not full data load.
- 33/33 rendered settled views across Cloudflare, SSH, MQTT, Local Agent, Android, Phone settings, Network, GitHub import, logs, Node diagnostics and Agents. Zero overflow/tab overlap, small/unlabeled control diagnoses, JS or request failures. Host/network GET 200. SPA shell 132–484 ms for SSH/MQTT/Agent/Android; document 2.082–3.622 s for Phone/Cloudflare/Agents. Network/Add GitHub/Logs/Node diagnostics 7–8 s were Lab document-fallback, not actual user clicks. Combined 87/87 main-screen/alias renders; only the 14 Static text links per viewport were small targets in this sample (PR2-05). No real mutations, all artifacts remain local. Dedicated GitHub page and Deployments route lack fixed aliases in current approved Lab; still unobserved, not failed. Existing Static detail slot observation pending. Current multiple Node/Python inventory cannot be selected by the present single-Node/two-Python resolver without a separately qualified bounded slot extension. No arbitrary URL or ID workaround.

## A3 · operational and documentation snapshot

Exact served panel owner/process unchanged. One point-in-time device observation: 3,793,028 KiB total RAM, 1,772,728 KiB available, panel RSS 264,128 KiB, free disk 12,942,618,624 bytes. No leak, endurance or maximum concurrency claim. Prior isolated P07 and P08 results are retained; actual client idle/transfer cancellation, physical screen-off/reboot and backup device-loss recovery remain separate prerequisites.

Current exact A8 private handoff actually describes an older pilot LIVE `0cfba66c`; it exceeds budget at 7,156 B. Public handoff has current LIVE but is much larger and stale in historic sections. Keep both branches' hot context accurate; update private documentation in exact QA candidate only, public docs independently (PR2-02). Current private MODULES and NAVIGATION_MAP also date 24 November / 9 December; update fact-level references (PR2-03/04). Public source and private runtime are deliberately separate: e.g. public main lacks the deployed shared `hosting-catalog-access.tsx` and differs on Start controller. This is a release-reproducibility consideration, not permission to bulk-copy private source to public main. Any public source promotion must have separate reviewed sanitized scope.

Flow ownership observed on exact A8: GitHub directory/review and Static import or runtime setup UI → Static fleet API / Node project API / Python HTTP adapter → per-runtime host storage/runtime; Termux file transport → typed Termux admin action → protected file-root adapter. Both stage/deploy and start operations remain separate; sharing frontend presentation does not imply identical runtime contracts. Existing scoped create, interruption, update/rollback, file operations and cross-runtime isolation witnesses are retained; no re-run or bypass. 201 backend quality test files, 156 admin test files, 5 backend and 6 admin recovery-named files, 13 Lab files. Counts are an inventory, not coverage. Current scoped qualification is more recent than formal 13 Dec full quality gate; reserve fresh final checkpoint for relevant changed/uncovered categories and report any deferred broad release verification.

## A4 · frozen corrective priorities

Existing Static one-of-seven detail observation: 24/24 renders, all eight fixed detail tabs at 390/768/1440; zero overflow, overlap, small/unlabeled control, JS or request errors. Same-project tab shell transitions 81–118 ms; initial document 3.059 s. This adds to 87 main/alias captures, total 111/111. No file/publication/lifecycle action clicked. Node/Python populated detail evidence remains limited by the existing Lab selector; do not bypass it. A0–A4 baseline is complete within this recorded scope, not full owner/browser/physical release acceptance.

**Corrective order:** PR2-02/03/04 public docs cleanup and corresponding exact A8 docs alignment; PR2-01 narrow controller budget correction; PR2-05 shared link hit target. Retain all original controls/guards, map targeted regression and exact source; runtime corrections grouped for one guarded deploy. A Lab-only missing-detail selector/alias enhancement must use explicit bounded exact-count, validated unique IDs and fixed routes, with separate A8 tooling qualification; no arbitrary project IDs/credentials. G quality gate before D1/D2; remaining P2/owner prerequisites tracked in follow-ups. No new runtime feature until these scoped repairs are verified.

## Next evidence

A1 fixed-route browser geometry/UX and source route matrix; A2 trace actual import/Start and File Manager responsibilities; A3 targeted operations, quality evidence and documentation review. Prior M3, P07 and scoped real-app receipts remain qualified in their stated scopes. No findings about actual rendering, usability, code cycles, client timing or missing coverage until measured. 

Public documentation corrective packet: compacted AGENTS and current handoff below existing unchanged context budgets, preserved historical sections via immutable links, consolidated the sole active PR2 queue, corrected source-derived navigation and module inventory, and recorded current Lab evidence/limits. Exact private F1 documentation aligned, original documentation and code budget gates PASS; public docs remain separate from device source.

## F1 · scoped corrective rollout

Exact LIVE `5006ce54` on paired A8. PR2-01: equivalent receipt helper, controller within original 350-line gate. PR2-02–04: public and private hot-doc corrections, original documentation/links, structure and boundaries PASS. PR2-05: common native catalog links with reserved row; mapped tests, types and UX-LOCK 376/376 PASS; final UI 31/31 and prior unchanged production-code Static navigation PASS. Fixture-only corrections retain lifecycle behavior, original timeouts/negative assertions and exact URL/selection witness. Exact 62-asset offline build, guarded activation and independent served LAN Vite source witness PASS. Earlier two asset-reference comparisons were inappropriate for the LAN Vite source mode; no wrong-bundle conclusion. Signed-in compiled protected delivery and a fixed Node fixture not observed; Homer, Leaflet, Flaskr and anonymous denial independently verified. Rendered follow-up below.

## G · scoped quality checkpoint (22 December)

- PR2-01: 353→350 lines under original controller budget; equivalent extracted message helper, mapped Node checks and unchanged ownership/publication guards. PR2-02: public AGENTS 9,943→9,065 B, handoff 50.6 KB→below 6,144 B; private documentation/links and registered code budgets now PASS. PR2-03/04: corrected current module and route contracts on both source tracks; no invented module or route deletion. PR2-05: shared component native targets and reserved row, confirmed by exact LIVE geometry below.
- 9/9 fixed catalog renders across 390/768/1440, zero small controls, overflow, JS/request errors, overlapping tabs or unlabeled controls; Static anchor height 16→32 px. Narrow separately A8-qualified Lab observer at 390px on exact LIVE: 7/7 full Wi-Fi addresses, 1 Wi-Fi+Public and 6 Wi-Fi+settings pairs; 14/14 sized ≥24×24 and center unobstructed; 6 adjacent-row before/after pairs, max shift 0 px. No links appeared in 5 Node/4 Python rows within the bounded read-only fresh-context sample; their populated variants remain unobserved. No authenticated context, account mutation or touch interaction claim. Scope-specific reopening conditions in [follow-ups](VALIDATION_FOLLOWUPS.md).
- Reused exact final/unchanged-source matched format, docs, structure, boundaries, budgets, types, mapped UI, 376/376 UX-LOCK; one offline build and guarded rollout for the coherent runtime packet, independently read back. No repeat passed tests or generic full release gate; signed-in remote, actual browser mutations, physical/reboot, upstream large apps and backup loss remain unqualified. Lab-only observer pinned at `68dec8bd` on separate tool branch, not deployed to production. Original tool restored.

**G: CLOSED SCOPED.** D1 is ready: measure current generic import admission and source/size boundaries, compare ZIP/folder/GitHub by common contracts; choose one bounded shared fix with exact bytes and failure/rollback witnesses. No product-specific exception, unreviewed execution or quota escalation without measurements. Full release acceptance remains separate.

## D1 · intake contract trace (22 December, in progress)

Exact live and QA baseline `5006ce54`, clean. One measured snapshot: 1,766,284 KiB available RAM / 3,793,028 KiB total, free disk 12,919,558,144 B; not a new import peak or capacity promise. Current effective source contracts differ:

| Runtime/channel | Bound and representation |
| --- | --- |
| Static | 100 files, 2 MiB per asset, 8 MiB extracted, 9 MiB ZIP; GitHub tree ≤600/1 MiB JSON. Buffered bytes. |
| Node | 128 KiB entry/extra, 192 KiB extra-text aggregate, 32 extras; 160 KiB per binary asset, 12 assets/512 KiB. Existing canonical stage 1100 KiB, independent HTTP request 1200 KiB; GitHub tree/response and contents transport separately bounded. Local three-file/folder text 320 KiB and ZIP 832 KiB expanded artificially narrower. |
| Python | GitHub 2048 files, 8 MiB per file, 64 MiB total; separately bounded tree/blob responses and verified SHA. Source stage distinct and bounded; no evidence of universal streaming. |

First correction candidate `4f0189e7` is **not live or QA-qualified**: one shared Node canonical stage envelope for root files, folder, ZIP and GitHub, preserving current stage/HTTP, per-file/signature/path/CRC/aggregate/ownership limits. Inert test additions cover a 340 KiB lock payload and encoded aggregate refusal; actual test outcomes pending. Original UX-LOCK stopped the reviewed source because the prior exact RA-CAP hash was frozen; a narrowly scoped exact-source qualification is in progress under the standing owner-approved exception mechanism, original baseline and unrelated-source negative checks retained. No bypass or rollout. Reconcile terminal paired evidence before further operations. Then mapped QA and actual isolated stage/rollback witness; broader artifact strategy follows. This does not certify 10k-file repositories or any app-specific launch.


### D1 · scoped qualification before rollout (22 December)

Candidate `488ca61a` replaces the earlier held candidate; LIVE remains `5006ce54`. Exact narrow UX-LOCK qualification preserved the immutable baseline and prior accepted source, with unrelated-source negative checks, 376/376 PASS. Focused backend and code budget tests, changed static gates and incremental format/admin types PASS. An isolated A8 inert mock pinned GitHub intake (10 requests), stage and readback admitted 619,928 raw bytes / 672,948 canonical bytes (673,073 HTTP body). Invalid binary and 1,164,468-byte canonical envelope refused without changing prior candidate, revision or bytes; subsequent update and rollback restored the prior verified source. No source executed, dependency install, LIVE change or browser acceptance claimed. Mapped UI planning HOLD resolved without changing timeout/guard; backend PASS; UI first batch 79/81, one 12-second pinned-GitHub interaction timeout and one combined local budget fixture resolved unexpectedly. ZIP batch skipped after earlier failure. No rollout; diagnose exact failing assertions/fixture under unchanged test timeout, then qualify remaining mapped scope.


### D1 · common intake correction deployed (22 December)

Final `9e444a4d` differs from `488ca61a` only in two test fixtures; exact extra-text 192 KiB boundary admitted and +1 byte refused while canonical 1100 KiB negative retained. Pinned large GitHub UI diagnostic passed original 12-second timeout; realistic pasted repository fixture preserves exact payload/stage/readback/no-deploy assertions and avoids per-character rerender cost. All five mandatory changed test files including previously skipped ZIP passed, prior unchanged recovery and backend PASS reused; UX-LOCK 376/376. One offline build (62 assets), guarded activation from `5006ce54`, independent LAN Vite source witness for 3 modules/8 markers, Homer and Leaflet HTTP/CSP, Flaskr stable HTTP 200 and anonymous protected origin 403 PASS. No signed-in protected browser mutation, stock large app or unreviewed source execution. This closes the common envelope/readback correction, not D1 artifact scope. Next: measured disk-backed larger-artifact admission without altering current small-source guards, with exact bytes/path and cleanup/rollback witness; choose smallest reusable existing storage path.


### D1 · isolated disk artifact and pinned GitHub qualification (22 December)

LIVE stays `9e444a4d`. A8 bounded writer fixture: 8 MiB / 64 files / 64 KiB chunks, exact digest, path and cleanup/refusal fixtures PASS. Separate 32 MiB / 256-file inert cost witness finished in 1,083 ms; process peak 67,624→97,104 KiB (+29,480 KiB) versus matched control +376 KiB; not a new product quota or actual browser memory measure. Compact Node schema-4 proof reuses existing stage/release owner, ownership checks and rollback; original legacy proof/revision evidence unchanged. Six static gates, UX-LOCK 376/376 and nine mapped Node host/build/backup/archive files PASS; mixed legacy+compact archive restore verifies same-size corruption refusal, valid re-attestation changes revision (stale approval refuses), restore preserves prior release and fixture data. Pinned GitHub backend `d80ecc99`: actual 63-file inert mocked inventory above 1100 KiB, bounded selected subtree traversal excludes irrelevant docs, incomplete inventory/stale digest/blob identity refusals preserve prior candidate, byte-for-byte stored source, cleanup and rollback PASS. Six static gates, UX-LOCK 376/376 and focused GitHub/host files PASS; transient 60 s planner HOLD resolved under original cap. These are isolated internal QA witnesses, not public ingress, stock application or real browser acceptance. Owner-account/readback integration pending; qualify existing owner-protected wizard and lost-response handling, followed by bounded ZIP/folder/runtime paths. No new deployment or quota.


### D1 · native Node artifact intake qualification (22 December)

LIVE stays `9e444a4d`; no artifact rollout yet. Existing protected native preview, stage and verified readback use one owner route for reviewed pinned GitHub and bounded local folder/ZIP. A8 candidate mapped static and owning UI suites, UX-LOCK 378/378 and actual protected isolated loopback HTTP test passed. Native fixture reviews 63 files above the legacy 1100 KiB envelope, checks the exact raw byte frame, retains the original folder review after invalid ZIP replacement, and stages once on an explicit action. Both acknowledged and lost-response cases retain their distinct verified outcomes: without browser digests and no acknowledgement, read-only checks cannot claim exact equivalence or repeat POST/Start. A larger valid ZIP follows the same wizard; prior File Manager ZIP budgets remain unchanged. Actual owner-HTTP transport checks a synthetic 63-file upload, exact stored bytes and protected readback, refusal of missing token/intent or foreign origin, malformed/truncated/trailing/encoded body and stale revision, previous release intact, no Start. Prior small-source and mixed archive witnesses retained. These are isolated A8 tests, not actual signed-in interactivity, broad compatibility or WAN acceptance. Next: use current Static and Python release owners and bounded acquisition, preserving their own file/path/runtime budgets; no arbitrary quota escalation or unreviewed execution. D1 remains open.


### D1 · native Static artifact intake qualification (23 December)

LIVE remains `9e444a4d`; no artifact rollout. Candidate Static acquisition admitted exactly 100 eligible files (>7 MiB) within the unchanged 100-file/8 MiB total/2 MiB per-file bounds, independently verified each pinned blob, Unicode/space/empty bytes and cleanup; 101 files, stale review, invalid blob and tampered/spool mapping refusal verified. The existing atomic release owner accepts verified chunks, retains legacy buffer paths and exact active-release/state checks; same-size corruption and stale/duplicate mapping leave previous release/pointer intact, verified rollback. Actual isolated owner-protected HTTP fixture through the existing GitHub route proves initial import, update, independent exact release bytes, missing session/intent refusal, stale review/state rejection, disconnect before serial publication without mutation, cleanup and rollback; no automatic Start. Shared owner scratch and original route tests were mapped; two pre-existing publication fixture literals (8 vs the existing shared installed catalog bound 64) were corrected without changing runtime source, quota, publication or intent assertions, and the full owning suite passed. Six applicable static checks, root/admin types and UX-LOCK 378/378 PASS; the corrected verified candidate remains staged, not LIVE. Python is next: reuse bounded acquisition and existing schema-1 proof/publishing transaction, preserve current admission limits, runtime/data review and no automatic Start. These witnesses are inert isolated fixtures, not real signed-in browser sessions, upstream network throughput or full production qualification.


### D1 · native Python artifact intake and scoped closeout (23 December)

LIVE remains `9e444a4d`. Staged `fd61eebb` retains existing Python 2048-file/8 MiB per file/64 MiB total admission, verified pinned identity, schema-1 source proof, settings, candidate checks and legacy reader for existing fixture callers. A8 isolated 68-file >16 MiB acquisition/one active blob fetch and exact bytes/empty payload, truncated/oversized/corrupt refusal and scratch cleanup PASS. Existing Python release owner writes attested chunks; same-size tampered spool, invalid/duplicate mapping and stale selection refuse without additional release or changed prior proof/data; positive boundary bytes and legacy proof compatibility PASS. Six focused host, workflow, runtime data, backup/archive files passed. Existing native account and workflow use the same guarded callback and no fallback on failure; six static gates, UX-LOCK 378/378 and mapped workflow/account tests PASS. Protected real loopback HTTP fixture with mocked pinned GitHub stages >2 MiB and exact empty bytes, checks authorization, stale/corrupt/mismatch refusal, no automatic Prepare/Start, previous release and schema-1 proof intact, cleanup. Final cross-runtime owner-session journey, remote pilot integration, Python HTTP and workflow regression all four PASS. No actual WAN/browser/stock upstream performance claim. No new quota or LIVE change. D1 **CLOSED SCOPED**; next D2 existing common guided review and explicit launch, D3 qualification and guarded rollout.
