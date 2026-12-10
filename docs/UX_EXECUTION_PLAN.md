---
status: active
owner: product
last_reviewed: 2026-12-06
purpose: Detailed UX sprint acceptance checklist
---

# PocketHost UX execution plan

**Current status: CLOSED_SCOPED / OWNER BROADLY ACCEPTED (7 December 2026).** The owner accepted the current panel appearance and requested closure. See the [current handoff](HANDOFF_NEXT_CHAT.md) for authoritative live/tool SHAs, receipts and nonblocking observations. All older dated sections and the original checklist below are historical scope/evidence, not active instructions. Unchecked comprehensive items remain unqualified or deferred, not passed by implication. No further UX implementation or test repetition without concrete new feedback or a new owner-authorized scope.

## 7 December — final owner acceptance corrections (UX-01–07, OPEN)

**Historical scope only, superseded by the [current handoff](HANDOFF_NEXT_CHAT.md).** The bounded final UX iteration is deployed and the owner broadly accepts the result. The final presentation patch has guarded operational readback, not new aggregate QA. Do not execute the old OPEN instructions below without new owner feedback.

Owner reported the following bounded final iteration. This supersedes the
nightly frontend freeze **only for these corrections**. Preserve the accepted
theme, global CSS, navigation primitives, runtime actions, data and UX-LOCK
baseline. No security sprint or new features.

- UX-01: align Static and Node project summary labels, icons, HTTP status and
  action order; remove duplicate back-to-list navigation when the existing menu
  provides it.
- UX-02: simplify Node runtime operations, replace technical identifiers with
  useful labels, retain honest manual HTTP history and avoid redundant actions.
- UX-03: zero custom screen CSS, inline styles or hand-styled standard controls;
  reuse existing framework components and shared loading/feedback.
- UX-04: one function in one canonical place. Remove duplicate deployment
  preparation navigation and repeated runtime/HTTP/port information; only show
  useful unmet preparation steps for a new candidate.
- UX-05: remove disclosures that cause the reported UX regression, initially
  Dependencies & build and draft requirements. Preserve existing unrelated
  disclosures, including navigation and theme customization; do not introduce
  new disclosures. The source gate compares existing occurrences against the
  fixed pre-cleanup source, and forbids them in the affected build controls.
- UX-06: organize Source around one import entry, staged/draft state, source
  editing and explicit staging; retain exact release/ownership and dirty-draft
  protections. No arbitrary new source editing capabilities.
- UX-07: stable Dependencies & build cards before/during/after delayed reads;
  one declared/locked package inventory, standard dialog for edits, useful
  build/install actions and clear status. Retain previous verified same-revision
  presentation during refresh without using it as current execution approval.

Initial implementation is limited to the reported Dependencies & build
regression: framework dialog, stable theme-token scroll slots and dependency
inventory. Unrelated disclosure cleanup is withdrawn; Brand Colors remains
unchanged. No deployment until scoped QA and real browser geometry
qualification. The existing UX-LOCK baseline and path rules remain unchanged.
Other owner corrections remain OPEN and require concrete evidence before
changes; do not claim visual acceptance or full cleanup.
Use existing Test Lab delayed GET replay on 390/768/1440, with stable anchors
(maximum 2 CSS px and CLS 0.02), no stale cross-release data or writes.

### 7 December — owner screenshots, Static/Node summary parity (UX-01)

Owner compared the BizPage G5 Node summary with the Orbit Static summary.
Use the accepted Static composition as the reference for both cards, with
only meaningful workload-specific differences.

- Remove Applications and Show all sites back-to-list buttons from both
  selected-project summary cards; the existing Node.js applications and
  Static websites sidebar entries already provide that navigation. Retain
  list access, browser navigation and appropriate recovery/creation routes.
- Use matching title placement, status row, spacing, native button variants,
  icons and alignment, with no custom styling or shared primitive changes.
- Use the same action order: Open application/site, Start or Restart, Stop,
  Rollback, Verify HTTP. Match labels for equivalent operations and use
  consistent HTTP state wording/capitalization, including not checked,
  checking, ready, not ready and unknown/unverified as appropriate.
- Align address/port presentation without implying a loopback address is
  reachable from another device. Keep the actual verified access URL and
  current action guards unchanged. Do not copy workload-specific metrics
  across types: preserve useful verified Static file/size/release counts;
  move the technical Node release ID to Deployments rather than showing it
  as a prominent summary label. Keep an actionable pending update indicator.
- Test both cards for consistent action order, absence of duplicate back
  navigation, preserved sidebar/list access and guarded lifecycle actions;
  verify running, stopped, unknown and delayed-refresh states on mobile,
  tablet and desktop. No invented Node metrics or changes to backend,
  routing, global theme, shared navigation or UX-LOCK baseline.

### 7 December — owner screenshot, Node Overview (UX-02/04/05)

Concrete owner evidence: running candidate, Overview, Runtime operations and
Deployment preparation cards. This is a bounded addition to the existing
UX-02/04/05 checklist, not a new redesign or a global disclosure ban.

- Remove the Readiness observations disclosure from Overview; do not show
  an empty history block (0/20), redundant explanations or technical release
  identifiers there. Preserve accepted manual HTTP observations, up to 20,
  and their truthful semantics in one appropriate existing diagnostic view;
  no inferred uptime or background monitoring. Keep Verify HTTP and its
  current result in the primary summary.
- Remove redundant Deployment preparation navigation (Open source, Open
  dependencies, Open data): Source, Dependencies & build and Data already
  have canonical top tabs. Remove the repeated runtime/deployment and HTTP
  status, loopback port, generic persistent-data reminder and startup
  contract from Overview. Keep useful technical details in the existing
  appropriate Settings or Data view, without creating new pages.
- A running, already-prepared candidate needs no Deployment preparation
  card. For a genuinely new or unprepared candidate, show only a concise
  actionable unmet prerequisite or verified blocker; do not present unknown
  or loading as a completed step. Preserve actual deploy/update controls,
  permissions, release freshness, dirty-draft checks and recovery behavior.
- Review Preview local response: it is a distinct plain-text diagnostic,
  not equivalent to Open application. Preserve its capability in a
  suitable existing diagnostic context rather than duplicating normal
  application access. Remove raw plan identifiers and Node/npm/dependency
  metadata from Overview when available in their canonical views; retain
  actionable errors.
- Regression tests cover the running candidate (no redundant card or
  disclosure), new/dirty/blocked candidate (needed steps and guarded
  actions remain), manual readiness history, and stable loading/refresh
  geometry. No shared theme/CSS or backend/data changes.

### 7 December — owner screenshot, Source workflow (UX-03/05/06)

The Source screen currently mixes import methods, raw editors, requirements,
release-scoped runtime settings, a file-name dump, draft clearing, staging
and candidate restoration in one card. The owner cannot readily understand
the intended workflow. Correct the existing UI, not the backend contract.

- Lead with an honest source state: verified staged candidate, unsaved draft,
  missing source or failed/unverified read. Distinguish the running release
  from the staged candidate and current draft. Derive dirty state explicitly
  rather than solely from source origin; keep the verified same-revision
  presentation during reads without treating a stale draft as current.
- One Source/import-method select, following the existing Static Hosting
  creation pattern in apps/admin/src/app/sites/site-creation-form.tsx:
  labelled selection followed by only the chosen method's controls.
  This supersedes the earlier proposed import-selection dialog. Reuse
  existing framework Select/Input/Button controls and accepted spacing;
  do not copy bespoke control styling or introduce a new visual pattern.
  Node options retain GitHub review/pinned selection, Import ZIP, Import
  folder, Import local files and Starter template. A neutral unselected
  state is appropriate when an existing candidate is displayed.
  Switching the method alone must neither replace a draft nor trigger
  a network request, stage, install or run. Do not invent repository
  association; preserve selected GitHub provenance and existing guards.
- Apply the same existing UI pattern to equivalent operations throughout
  this bounded UX correction: first inspect the accepted Static screen
  or existing framework component, then reuse its structure, labels and
  interaction semantics where equivalent. Prefer an existing pattern over
  a new per-page design; differences must reflect real functional needs.
  No global redesign, shared primitive changes or custom screen CSS.
- Show a compact source inventory with meaningful file/asset counts and
  an explicit file review/edit action using existing framework controls.
  Keep the existing package.json, package-lock.json and server.mjs editors
  and validation; no new arbitrary file editing. Avoid long file-name dumps,
  empty asset rows and native content disclosures in this working view.
- Keep source-specific prerequisites actionable (for example a missing
  npm lock directs the user to Dependencies & build). Generic deployment
  contracts belong in existing help/technical context, not a prominent
  accordion. Runtime configuration edits still change the manifest draft
  and require staging; present them as such, with one canonical editor,
  rather than implying immediate live Settings changes.
- Make Validate and stage source the clear primary action for an edited
  draft, with the actual eligibility and disabled reason. Loading staged
  source is a recovery/discard operation, not a routine second import.
  Keep previous-candidate restoration distinct from live rollback.
  Clearly protect dirty drafts against accidental replacement or clearing
  and keep imported-file clearing an explicitly scoped draft operation;
  verify current replacement and restoration semantics before changing UI.
- Regression tests: only the selected import method is visible; changing
  methods does not mutate the draft or start an import; all existing import
  paths, damaged ZIP retains the draft, missing lock blocks staging,
  explicit stage only, stale responses
  and dirty draft protection, previous-candidate restoration, unchanged
  live release, and stable geometry during reads. Use existing framework
  dialogs, loading and feedback; no global theme/CSS or backend changes.

### 7 December — owner screenshot, Dependencies & build (UX-03/04/05/07)

The live screenshot shows uneven stacked actions, two disclosures, raw npm
commands, repeated technical status, an ambiguous release-in-use blocker
despite build not being required, and blank space before the build result.
Owner reports delayed rendering and page jumps. The earlier unshipped
dialog/table/fixed-slot slice is only a starting point, not visual acceptance.

- Reuse the existing card header, status row, action alignment, table and
  feedback patterns from accepted screens. Dependencies and Build use the
  same hierarchy: meaningful current-candidate status, relevant data,
  concise actions. Group equivalent buttons in a responsive row, not
  arbitrarily stacked; use the existing framework table and button variants.
  No new screen-specific styling or changes to shared primitives.
- One always-accessible package inventory: package, required range, locked
  version and dependency type. No collapsed list, repeated package listings
  or raw candidate ID. Clearly distinguish lockfile versions from installed
  versions and verified package integrity from mere declared requirements.
  Keep draft requirements editing in the existing framework dialog.
- Map verified review states to concise human-readable statuses (prepared,
  installation required, not required, blocked, unverified; build not
  required, dependencies needed, ready to build, verified, blocked).
  Avoid repeated checked/setup labels, command dumps, true/false flags,
  irrelevant artifact warnings and raw blocker codes. For not-required
  build, artifactVerified=false and release-in-use are not a failed build;
  retain actual blockers whenever an operation is applicable. Preserve
  commands and review information when needed for explicit approval.
- Present Install dependencies and Build according to the current verified
  requirement and eligibility; do not suggest reinstall/build for an
  already prepared or not-required candidate. Keep useful syntax validation
  independent of build execution; give concise disabled explanations when
  prerequisites are unmet. Re-read authorization/eligibility on explicit
  actions; presentation-only cached results never authorize mutations.
- Audit initial entry, refresh, draft edits and candidate/revision changes.
  The current observation hook uses Promise.allSettled and commits both
  reviews together, so the faster response can be held by the slower one;
  inspect repeated GETs, independent read completion and effect cancellation
  before changing it. Keep each card's loading and verified display stable;
  never show another revision's result, or treat failed reads as success.
  Use shared HostingLoading/RefreshStatus and existing page loading
  indicator. No duplicate spinners, inline expanding notifications,
  arbitrary blank spacers, clipped text or unnecessary nested scrollbars.
  Existing fixed-height slots alone are not proof of good geometry; avoid
  replacing jumps with permanently oversized empty cards.
- Test first entry and refresh with independently delayed, failed and
  out-of-order review responses, both arrival orders, empty/large inventories,
  dirty draft, prepared/not-required and genuinely blocked candidates.
  Check stable controls/card anchors at 390/768/1440, maximum 2 CSS px and
  CLS 0.02 during refresh, no overlap/overflow, no cross-release data or
  unintended writes. Keep valid explicit-action regression tests. Real
  browser measurement remains required; no deploy based on unit tests alone.

### 7 December — whole Node workspace functional/visual review (UX-01–07)

Owner rejects incremental cosmetic fixes that merely hide clutter behind
disclosures. Review all nine selected-project tabs as a single composition.
A disclosure is not a solution to redundant or poorly organized content.
Remove unnecessary information, use normal peer cards and existing
framework lists/tables, and retain optional detail only when it serves a
distinct purpose. No blanket removal of menus, selects, or legitimate
secondary information. No nested Card inside Card for independent functions.
Use the accepted Static workspace as reference; do not modify shared
primitives/theme/global CSS or introduce new screen-specific styling.

- **Overview:** Current runtime and actionable next step only; remove duplicated deployment preparation, readiness disclosure and raw plan/port details as above.
- **Source:** One import select, honest draft/candidate/live state, compact inventory, explicit edit/stage/recovery. Remove redundant disclosure and long file-name dump.
- **Dependencies & build:** One package inventory, standard editing dialog, aligned actions and independent verified reads; no unnecessary commands/flags, duplicated list or artificial space.
- **Deployments:** Verified source/release roles and bounded lifecycle history; history visible in its normal card, no Show/Hide. Keep protected-mode rollback review distinct from source restoration. Avoid extra refresh buttons and raw release IDs as primary labels.
- **Logs:** One runtime log card with shared loading and honest empty/error states. Retain raw log lines unchanged, do not repeat runtime status. Verify delayed refresh and no stale log from another project.
- **Traffic:** Already shared with Static. Keep metrics, charts, HTTP status and paths; shorten generic explanations where useful without losing measurement scope/currentness. No duplicate graph or new disclosure. Do not change shared view absent evidence of a concrete regression.
- **Data:** Current storage, detached local snapshots, project migration and read-only SQLite have different purposes. Remove nested decorative borders; use peer cards for independent functions, retain explicit read/verify/restore approvals and truthful storage/backup limitations. Review schema presentation, long IDs, empty rows and loading separately.
- **Public access:** Shared Static/Node component. One status, address and appropriate actions; inspect repeated explanations, publish/unpublish feedback and URL changes. Preserve public reachability distinction, exact project matching and authorization.
- **Settings:** Technical details and archive action, owner access when required. Eliminate nested border in Danger zone; prevent duplicated runtime/HTTP facts and avoid exposing technical internals as primary status. Preserve owner and stopped-runtime checks.

Initial structural implementation of this review: standalone Runtime history
is visible without a disclosure; Data storage, migration and SQLite render
as peer cards; redundant inner borders are removed in standalone Data and
Danger zone. Legacy embedded behavior and all API/authorization contracts
remain unchanged. Other listed corrections are OPEN, not automatically
qualified. Add focused regression assertions for composition and preserve
functional tests. Final acceptance must cover all nine tabs at 390/768/1440,
including initial read, refresh, empty/error, relevant running/stopped and
draft states. Inspect shared components without redesigning accepted screens.
No deployment until required QA and browser qualification.

## 6 December — Node Hosting UX regression (owner reopened, implementation pending)

Owner screenshots compare the running BizPage G5 test project with the accepted Static Hosting Orbit workspace. G1–G5 backend qualification remains CLOSED_SCOPED; new browser acceptance is HOLD. Current source at admission: `5129f5b8e6793bf69cd348ae8a27c36867b5e77a`; last historical live evidence: `2a40f7f046e1cb730be1f4d0924459b2c06cf8f6`. Re-attest live before changing runtime source.

| ID     | Priority | Correction / acceptance                                                                                                                                                                                                                                                                                                                    |
| ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NUX-01 | P0       | Initial read and refresh: never present absent runtime as a verified unassigned port, unavailable execution or missing deployment. Reuse existing Hosting loading/read conventions; retain verified display samples on refresh without granting stale action permissions. Prevent geometry shifts when lifecycle/overview controls arrive. |
| NUX-02 | P0       | Align Node summary and primary lifecycle/HTTP actions with accepted Static Hosting (Orbit), native controls and compact rows. Avoid duplicate controls/status and retain exact action guards. Runtime memory and uptime require verified per-project evidence; never infer or fabricate them.                                              |
| NUX-03 | P0       | Establish whether a usable local application link exists. Plain-text loopback response preview is not an interactive app. Inspect existing Static/Node routing and ownership contracts; preserve loopback and no WAN exposure. Do not invent a URL or add an unreviewed proxy.                                                             |
| NUX-04 | P1       | Catalog status must distinguish source readiness from verified running/stopped state and unknown/loading.                                                                                                                                                                                                                                  |
| NUX-05 | P1       | Existing staged source should be discoverable without misleading example draft; read only on entry when appropriate, preserve unsaved edits and source/release distinctions. Review persisted GitHub provenance before displaying it.                                                                                                      |
| NUX-06 | P1       | Dependencies/build and deployment preparation: show verified current release status, distinguish not required/not checked/failed, reduce redundant manual reads; keep explicit operation-specific execution approvals.                                                                                                                     |
| NUX-07 | P1       | Data, releases, logs, settings and public access: align semantic presentation with accepted Static patterns, no new settings or public exposure by implication.                                                                                                                                                                            |
| NUX-08 | P1       | Qualify GitHub wizard and browser ZIP path separately using a disposable owned fixture; no overwrite of running G5 project.                                                                                                                                                                                                                |

First coherent code slice: NUX-01/02, comparing current source against accepted Static composition. Capture exact-live baseline, then feature-local implementation and mapped A8 QA, one guarded deployment, matching Mac read-only Test Lab before/after at 390/768/1440, including delayed reads. Use existing 2 CSS px / CLS 0.02 refresh criteria where applicable and report initial-load behavior separately. Do not alter UX-LOCK baseline/guard, shared UI/theme/CSS, protected services, other hosting projects or G5 data. No test-all or duplicated deploy QA. Later slices follow actual evidence; no blanket redesign or security sprint. Owner visual acceptance is required for closure.

### 6 December — Node UX implementation checkpoint

Exact live source `ca09cb28db0618c624dcb515a9e5c37f15fe9b04`:
focused A8 QA PASS (format, admin types, two Node and two UI test files),
guarded deployment PASS, UX-LOCK 140 paths, protected services unchanged.
See [A8 QA receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-nux02-http-summary-qa-ca09cb2-20261206-v4.json)
and [A8 deployment receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-nux02-http-summary-deploy-ca09cb2-20261206-v1.json).

NUX-01: initial inspection and presentation-only refresh sample deployed.
Node Traffic on `23f6b97` and Overview on `ca09cb2` each pass three
700 ms delayed GET replay cases: 0 px movement, 0 shift score, no removed
anchors, unknown requests, writes or errors. Nine settled views on
`ca09cb2` show no overflow, overlap, unlabeled controls or request errors.
Initial entry observation 5856 ms, previously 8488 ms; single observations,
not a performance benchmark or full initial-load layout-shift qualification.
Owner visual acceptance remains pending.
[Mac Overview receipt](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-nux02-http-summary-after-ca09cb2-20261206-v1.json).

NUX-02: persistent Verify HTTP and status deployed in the project summary;
manual readiness history survives tab changes. Next narrow correction is
a summary shortcut to the existing rollback review, not a lifecycle
mutation. No runtime metrics inferred: the browser RuntimeState contract
has no verified per-project memory or uptime fields.

NUX-03: the existing static address uses the separate LAN origin on
18879 and the owned static-only /h2 route. Node documentation explicitly
limits the allocated loopback port to the A8. The Node preview API returns
bounded plain text, not an interactive application. A separately
authorized private LAN Node ingress design is required before adding a
remote-browser link. No WAN, public publication, admin-origin proxy,
or relaxed ownership checks are implied.

### Owner direction — 6 December, trusted LAN functional MVP

Owner explicitly confirmed private LAN access to Node applications,
the Static Hosting equivalent open link and an available publication
action. Remove redundant manual review/consent interactions for trusted
LAN operations; the operation button itself expresses intent. No separate
security sprint until the functional MVP is finished. Keep automatic
ownership, release identity, dirty-draft, single-flight and readback
checks; do not make real public publication or destructive fixture
changes part of automatic QA. Protected mode remains an optional host
policy, not the current trusted-LAN workflow.

First simplification: direct trusted-LAN lifecycle/deploy/rollback
and dependency/build buttons with automatic exact-release review.
Separate private LAN application origin is still to implement, preserving
root-relative frontend assets and application API methods. Reuse existing
Node publication integration; expose the option without automatically
publishing BizPage. Qualify each slice on A8, no full suite.

### NUX-03 implementation — private Node application origins

The trusted-LAN direct-operation slice was qualified and deployed at
`287af35`. Reuse the existing Node application HTTP proxy for LAN on the
exact Wi-Fi bind, with a separate listener at each existing allocated
Node port (19300–19331); the app itself stays on loopback. Empty/stopped
ports have no target. A collision leaves that LAN port unavailable without
stopping another service or blocking the existing admin/static listeners.
The verified runtime response reports a LAN port only for a running
project with a live listener. This supports root-relative HTML, JS, CSS
and application HTTP methods without rewriting app source. No public
connector is launched in this slice. Qualification pending.

### NUX-03 A8 readback and publication follow-up

Live `07158d1` passed focused QA and guarded deployment. The owner
application link `http://192.168.0.16:19300/` returned HTTP 200 on all
five actual BizPage routes: HTML, JS, CSS, health and companies API.
The readback originated on the A8 LAN interface, not a separate
client device. Publication was stopped and disabled; no data was
changed. The next slice enables the existing Node Quick Tunnel feature
in the trusted-LAN launcher, with the same deliberate public publish
action as Static Hosting. Automated QA uses fixture connectors only.
No actual BizPage publication or public admin access is requested.

### NUX-01 initial-load diagnostic — 6 December

At live `3e1258d`, nine read-only Mac observations rendered without
overflow, overlap or JavaScript/request errors. Three delayed Overview
refresh replays had zero movement and zero layout shifts. The single cold
entry observation was 11297 ms (shared across three viewport captures);
tab changes were 96 and 92 ms. This is not a statistical benchmark.
A8 sequential LAN GET timings were catalog 29 ms, releases 26 ms,
runtime 206 ms and plan 1495 ms. The plan synchronously spawned Node and
npm version commands, blocking the Vite event loop. The scoped correction
runs the informational version probes concurrently, coalescing only
overlapping probes and retaining no completed cache. Candidate, source,
dependencies and environment are rechecked after the asynchronous read;
mutation admission still runs its original fresh checks. Qualification
and post-deploy timing are pending. Frontend cold-module latency remains
a separate concern.

### NUX-01 backend timing and NUX-05 source entry

Live `9b79862` passed targeted QA and guarded deployment. Two overlapping
LAN catalog reads finished in 64 and 58 ms while the plan was still
pending (1387 and 1365 ms total). Sequential LAN plan timing was 1409 ms
versus the previous 1495 ms single sample. BizPage returned HTTP 200,
publication remained enabled and stopped. No cold-browser improvement
is claimed from these API observations.

NUX-05 first slice: entering Source for a trusted-LAN project with a
staged candidate and an untouched example automatically reads the exact
candidate into the editor. Use the existing loading component and source
validator; never stage or execute on entry, never overwrite a dirty
draft or a selected GitHub import. A failed read is explicit and leaves
the manual load action available. Existing loaded editors are not
automatically replaced when a remote candidate changes. QA pending.

### NUX-05 deployed observation and NUX-06 build entry

Live `2e07a1e` passed focused QA, guarded deployment and nine read-only
Mac captures. Common summary heights were unchanged (233/149/149 px);
no JS errors, failed requests, overflow, overlap or unlabeled controls.
Single first navigation was 9275 ms versus 11297 ms previously.
Source tab readiness was 115 ms, not proof of editor contents.
Visual owner acceptance remains open.

NUX-06 first slice: trusted-LAN Dependencies & build automatically
reads validated dependency and build observations on entry and refresh.
The observation is presentation-only, scoped to the current candidate.
Actual install/build still performs fresh review before mutation.
No automatic npm command, build or source change is initiated.
Protected mode remains unchanged. Focused QA PASS at `eaaab4c`, guarded
A8 deployment PASS (41.521 s) and [Mac observation](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-nux06-build-entry-after-eaaab4c-20261206-v1.json)
OBSERVED: nine rendered views, zero JS/request errors, overflow, overlap
or unlabeled controls; common summary heights unchanged. Build cards
are each 32 px taller at rest with added status content. No delayed
build-read replay; navigation readiness is not verified content.
NUX-06 CLOSED_SCOPED engineering; owner visual acceptance remains open.
See [overnight handoff](HANDOFF_NIGHT_2026-12-06.md) for backend-only work.

## Current owner feedback — queued corrections (5 December)

**DEPLOYED_SCOPED — technical implementation and focused QA complete; owner visual and real multi-site functional acceptance pending.** The accepted 4 December visual baseline remains
in force except for the following owner-requested follow-up. Start with the functional two-site failure below; then address the four UX
items. See the [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md) for functional
investigation and acceptance.

### 5 December — deployed corrections and scoped qualification

Verified A8 live source: `5fcc4584a2738857d578d60c01b9a1812ab438ef`.
[Guarded deployment and live readback](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-deploy-5fcc458-20261205-v1.json) PASS:
28.401s total, 18.414s guarded refresh, UX-LOCK 71 checked paths, exact
clean live source and HTTP reachable, protected services unchanged, limit
eight and zero active publications. No tests were repeated in deployment.

| Dialog scope                                       | Qualified source | Focused A8 result                                                                                                                                                                                                                   |
| -------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Common confirmation contract, UX-LOCK, publication | `a2a62cd`        | [PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-publication-qa-a2a62cd-20261205-v1.json)       |
| Static lifecycle, release and removal              | `e09f720`        | [PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-static-sites-qa-e09f720-20261205-v1.json)      |
| Node Hosting                                       | `ce46a26`        | [PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-node-qa-ce46a26-20261205-v1.json)              |
| Local Agent, SSH, Android, owned demo              | `622d469`        | [PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-agent-ssh-android-qa-622d469-20261205-v1.json) |
| Termux files, packages, backups and terminal       | `7f0956a`        | [PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-termux-qa-7f0956a-20261205-v1.json)            |
| Runit lifecycle, recovery and typed source actions | `5fcc458`        | [PASS](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-runit-qa-5fcc458-20261205-v1.json)             |

Final runit receipt includes admin typecheck and a zero-match scan for
direct `window.confirm/prompt/alert` calls under admin source. This does
not certify every possible alias or live interaction. Preserve the typed
identity and second decision for previously two-stage operations.
Scoped receipts carry forward unchanged checks; whole-product regression,
standalone build and visual acceptance are not claimed. No real service
mutation or public publication was performed by automated QA. The
deployment task checked zero active publication sessions before refresh
and again after it; that was an external historical guard. Owner direction
on 5 December removes this requirement for future DEV panel deployments.
The subsequent independent worker at `cbb16b7` passed focused lifecycle QA
and deployment; the subsequent real two-site restart acceptance passed with
unchanged URLs, worker/connector identities, and successful HTTPS probes.
Do not start a new security/tooling scope or repeat qualified checks
without owner direction.

### 5 December — historical diagnosis and dialog admission

- Public HTTPS readiness at `34b45f8`: scoped A8 format, admin types,
  backend and mapped UI PASS. Live read-only diagnostic confirmed two
  independent connectors and public HTTPS HEAD 200; exact transient cause
  remains unproven.
- Quiet static publication UI at `3daa9cd`: component tests passed,
  navigation fixture expected Publish enabled for a stopped site and failed.
  Test-only correction `5942a74`: focused navigation QA PASS. The production
  code is unchanged by that correction. Combined scoped evidence covers
  items 1, 3 and 4 below. Subsequently deployed at the source above.
- FAST FLOW focused-file selector qualified at `0d03c9b`; the A8 QA and
  DEV checkouts have no active Git hooks. Continue with named mapped files,
  not blanket test repetition.
- [Native dialog inventory](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-confirmation-inventory-5942a74-20261205-v1.json)
  completed on exact `5942a74`. Direct browser confirm/prompt calls occur
  in Static release/lifecycle/publication, Node, Local Agent/SSH, Android
  actions, Termux files/packages/backups/terminal/workspace and runit
  lifecycle/recovery/source actions. Five typed prompts must retain exact
  identity matching and subsequent confirmation. The legacy shared
  `components/public-access-panel.tsx` has only a test consumer in this
  inventory, not an active route; its native confirmation was migrated in the qualified first slice.
  This is a direct-call grep, not proof against every possible alias.
- **Owner approved the narrow shared dialog exception (5 December).**
  Permit only `components/action-confirmation.tsx` (new) and
  `components/public-access-panel.tsx` (confirmation migration), with
  unchanged baseline and the existing risky-source checks. Do not modify
  Dialog/Button/Input primitives or other shared components. First slice:
  common confirmation contract, active static publication and legacy
  publication; remaining feature calls migrate in scoped groups.
  Implemented shared component uses existing Base UI Dialog and Button/Input,
  cancel/escape, operation-specific labels, exact typed-value confirmation,
  revalidation after asynchronous confirmation, and exactly-once execution.
  No global styles, new dependencies, backend changes or blanket permissions.
  Keep actual live publications intact until a permitted deployment window.

1. **Static Public access: remove redundant stopped-state text.** For a
   confirmed stopped publication, the existing Publish to Internet button
   conveys the state; omit the visible "Not published" line and unnecessary
   empty space. Preserve initial read, actual transitions, errors, unknown
   state, explicit public intent, assigned URL and the reachability distinction.
   Do not remove the Cloudflare overview's useful aggregate count.
2. **Application-wide framework confirmation dialogs.** Replace native
   browser confirm/alert/prompt interactions wherever present in the admin
   application with the existing framework dialog pattern (Base UI
   `apps/admin/src/components/ui/dialog.tsx`, native theme/buttons).
   Source spot-check already confirms `window.confirm` in Static publication,
   Static detail/release/delete, Node lifecycle and snapshot deletion,
   Termux files/packages/Restic/system backups/workspace actions, Local Agent
   operations, and shared Public access. Inventory all production call sites
   (including aliases and any existing custom dialogs) before implementation;
   this spot-check is not an exhaustive audit. Reuse one consistent confirmation
   component/contract, no dependency, global stylesheet or redesign. Preserve
   operation-specific consequences, cancellation, correct target identity,
   stale-state/ownership checks and one execution per explicit confirmation;
   do not introduce new confirmations or silently weaken existing safeguards.
   Use clear action labels, destructive styling where appropriate, keyboard
   focus/escape, theme parity and mobile fit. The owner requests this narrowly
   scoped system-wide exception to feature-local UX: plan the minimum shared
   confirmation change under the existing UX-LOCK review procedure, not a
   general unlock or guard bypass. Resolve any guard conflict explicitly before
   implementation; accepted layout/theme/refresh foundations otherwise remain
   frozen.
3. **Static publication: eliminate Unpublish/Refresh flicker.** Current
   `use-static-publications.ts` toggles `busy` for every background GET;
   `static-public-access-panel.tsx` uses that flag for the Unpublish disabled
   state and RefreshStatus. Separate initial/manual refresh, user mutation and
   silent transition polling feedback. Keep the action row mounted, geometry
   stable and actionable states visually consistent between poll ticks. Use
   existing status patterns; show a stable meaningful Starting/Stopping
   state rather than a new animation each second. Preserve serialized writes,
   bounded polling, visibility rules, stale/error fail-closed behavior and
   disabled actions when genuinely unsafe. Confirm with delayed fixture
   responses; no real publication during automated QA.
4. **Static publication: remove the misplaced trailing card spinner.**
   Owner screenshot confirms a spinner at the far right of the Quick Tunnel
   status row. Source review confirms this is the shared `RefreshStatus`
   fallback loader, not a bespoke spinner: `pageRead={!action && !transitioning}`
   switches away from the established header read indicator during mutations
   and transitions, and `pending={busy || (transitioning && !error)}` keeps
   the fallback visible. Reuse the current application loading conventions:
   `SiteHeader` / `PageReadContext` for foreground initial/manual reads,
   `ContentLoading` / `HostingLoading` only for first-load missing content,
   and stable existing action/status feedback for publishing/unpublishing.
   Silent background polling must not register as a foreground page read.
   Keep meaningful Starting/Stopping/error states; no far-right card spinner,
   duplicate indicator, newly invented loader, or global refresh component
   change. Check actual loading behavior in the surrounding Static workspace
   and Cloudflare overview, including delayed reads and mutation settlement.
   Preserve shared components and UX-LOCK; make this a feature-local correction.

5. **P0 functional blocker: second public static site fails DNS.** Owner
   reports Orbit opens over HTTPS, while Between shows an assigned address
   in PocketHost but Chrome returns DNS_PROBE_FINISHED_NXDOMAIN. Diagnose
   existing A8 sessions, connector readiness, origins and DNS independently
   before modifying code; preserve the working publication. See the
   [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md#cf1-multi-site-mvp--functional-correction-in-progress).

Acceptance: no redundant stopped label; no native browser dialog for migrated
application actions; Cancel/Escape issues no write, explicit confirmation
issues exactly one correct write; no visible button/Refresh oscillation or
layout shift during polling; no trailing card spinner or duplicate loading
indicator; actual failures remain visible. Review affected
routes in both themes and mobile/desktop, run only relevant exact-source A8
QA and guarded deployment under the existing owner consent. No Node hosting
runtime, unrelated UX cleanup or new security scope. Tunnel lifecycle/API
changes are limited to the functional correction recorded in the Cloudflare
roadmap. Real multi-site owner acceptance remains separate.

## 29 November — Overview deduplication qualified; next Services slice authorized

**READY_FOR_ACCEPTANCE — technical PASS; owner visual review pending.**
Current verified A8 live source: `5aed383aa95280e17856536612d4ec0e6a22655e`.
The owner approved deleting duplicate Dashboard monitoring feedback and Host
inventory, then explicitly authorized continuing obvious UX cleanup without
repeated questions. Hosting remains accepted for its existing scope.

- Removed the standalone Monitoring status card; source availability, errors
  and useful warnings remain in the relevant metric/chart cards. Removed Host
  inventory and its navigation entry; legacy /host redirects to /packages.
  Node version and architecture are shown in Packages & Software using the
  existing snapshot. No telemetry polling or backend API changes.
- [A8 QA](https://github.com/MichalMatu/local-agent/commit/b881cacfa48f2b16a3b184553c9aab4e97ea43ba):
  10/10 checks, 46/46 selected UI files, 10 batches, budgets PASS. Initial
  Cloudflare fixture failure passed in isolation; fixture sequencing was
  corrected without changing publication code or weakening assertions.
  [Build](https://github.com/MichalMatu/local-agent/commit/1fa97fc0ae50c0e7805f44917e2430044088e4c8)
  and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/dad0591a25bcc0102f59bbd7285d59ed0ad7f971)
  PASS. Exact live SHA, owned PID/start ticks and HTTP routes verified;
  protected services, hosted inventories, publication and owner policy/token
  unchanged.
- Mac read-only [Overview baseline](https://github.com/MichalMatu/local-agent/commit/2b75fed2289e560b814880ca7d46534793fd2149)
  and [Packages baseline](https://github.com/MichalMatu/local-agent/commit/9c3a9262d588a6aa14100feb6d40fbe85c88ef08)
  at 86f7ea4; [after](https://github.com/MichalMatu/local-agent/commit/63c6c288436e025b447799af84648042c293a320)
  at exact live/tool 5aed383, 9/9 views, 15 local screenshots, zero JS errors,
  failed requests, horizontal overflow, tab overlap, small or unlabeled
  controls. Dashboard card count 12 to 11; first card remains at 72/80/80
  CSS px. Packages still has a body refresh and first card at 140/120/120.
  Host API returned HTTP 200 with expected shape. Geometry is not manual
  visual approval; pixels remain local, no live control interactions or full
  backend regression were run.

Next slice: Services pages, starting with Runit and Autostart. The owner directed removal of the redundant Services landing page and its route (no redirect) on 2 December. Capture exact-live before
views; use existing cards-first shell, native cards and one route-owned
refresh where safe. Preserve distinct explicit probes, log reads, ownership
guards and service actions. Do not auto-trigger mutations, clear required
confirmation gates or remove independent service routes. Qualify each slice
before moving on. Owner visual review remains open but is no longer a
prerequisite for starting the next obvious cleanup slice under the latest
owner instruction.

## 29 November — Overview cards-first migration qualified (historical; deduplication qualified above)

**READY_FOR_ACCEPTANCE — scoped technical PASS; owner visual review pending.**
Verified A8 live source: `86f7ea465f11c63a4b77bef22fb5fe9f910b2f57`. Hosting remains accepted.

Dashboard, Monitoring and Host inventory use the existing StandardPageLayout
with a single route-owned master Refresh, accessible hidden page heading,
shared card gutters and native controls. Dashboard and Host inventory share
the compact metric card; Dashboard history controls are inside the resources
card. Monitoring retains process filters, sort, details, source information
and stale snapshot/error feedback. Host and Monitoring cancel obsolete
requests on navigation or refresh. Existing Dashboard polling cadence,
chart semantics and read-only API contracts are preserved.

- [A8 QA](https://github.com/MichalMatu/local-agent/commit/e8b738bfdec94cbec2550e273ef9a73575be114c):
  4/4 gates, 7/7 selected UI files in two batches, budgets PASS.
  [Build](https://github.com/MichalMatu/local-agent/commit/5f097d84b9898610ed629f183d08f3e790afc197)
  and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/f5175f22660de778d93587eb18dbc63eff8d7d0d)
  PASS. Exact live SHA, owned PID/start ticks, HTTP routes and source readback
  confirmed; both hosting inventories, publication, owner token/policy and
  protected services unchanged.
- Mac read-only [before](https://github.com/MichalMatu/local-agent/commit/f3fda545407c3344cfd267bc4d1187726e253387)
  at A8 live a5ec564 (docs-only tool 5bd4782) and
  [after](https://github.com/MichalMatu/local-agent/commit/2b75fed2289e560b814880ca7d46534793fd2149)
  at exact live/tool 86f7ea4: 9/9 views each, 17 and 15 private screenshots.
  Zero JS errors, failed requests, horizontal overflow, tab overlap,
  small-control flags or unlabeled controls in these captures.
  Host API HTTP 200 with expected shape. First-card top coordinates
  (mobile/tablet/desktop, CSS px): Dashboard 284/220/220 -> 72/80/80;
  Monitoring 180/140/140 -> 72/80/80; Host 144/124/124 -> 72/80/80.
  All after views have one accessible hidden H1 and no body-level Refresh.
- Evidence is scoped: screenshot pixels remain private and were not
  inspected by the coordinator; geometry is not manual visual approval.
  Live capture did not exercise Refresh, filters or chart controls.
  Selected fixture tests passed; full-product regression not rerun.
  No performance improvement claim from single navigation timings.

Owner review: <http://192.168.0.16:18878/dashboard> and the two other Overview
routes. Await acceptance or specific feedback before migrating another
module. Documentation-only closeout; no A8 restart.

## 29 November — Hosting accepted; Overview migration authorized (historical scope; qualified above)

**Hosting ACCEPTED for the current stage by the owner.** Running source
`a5ec56440c5e68fafafce38b61149f681bae6a3f`. Do not reopen Hosting for
optional refinements during the next slice. Historical evidence and
limitations below remain valid; this is not whole-product acceptance.

**Overview — original authorized scope.** Owner authorizes direct audit and corrections
on Dashboard (`/dashboard`), Monitoring (`/observability`) and Host
inventory (`/host`), using accepted Hosting composition as reference.
Source audit identifies three separate local page header/Refresh patterns,
nonstandard outer gutters and card grids, free-floating status/help
content, inconsistent metric-card padding and loading presentation.
Move Refresh into the existing shared shell, use cards-first composition
and consistent native card actions and metric spacing. Keep the actual
telemetry source availability, stale/error states, polling cadence,
process identity/filtering, read-only semantics and chart data intact.
No Hosting runtime change, new dependency, backend redesign or service
operation in this slice. Capture exact-live before views, then qualify
changed source on A8, guarded deployment and matching after views.
Owner acceptance of the next slice remains open.

## 29 November — compact HTTP feedback and Static Hosting footer cleanup (historical evidence; Hosting accepted above)

**READY_FOR_ACCEPTANCE — scoped technical PASS; owner visual review pending.**
Verified A8 live source: `a5ec56440c5e68fafafce38b61149f681bae6a3f`.

- Removed repeated generic trusted-LAN footer from the Static website list,
  create and detail routes. Existing access policy and actionable warnings
  are unchanged. Static Verify HTTP reports its result in the existing
  badge, without a second success sentence. Node live readiness likewise
  uses a compact summary badge and no duplicate acknowledgement. Existing
  failure, stale-read and mutation guards remain intact.
- A8 [QA](https://github.com/MichalMatu/local-agent/commit/15ffbe39d6b07870c0d0300e9b41ff9b921ae20b):
  5/5 gates, 23/23 affected UI files in five batches, budgets PASS.
  [Build](https://github.com/MichalMatu/local-agent/commit/e592db91029bc2aefd961e067d6fb535b3b00db4)
  and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/734ce04432924b2e4ef7c3b8f163517a5c64e8a1)
  PASS; live owner/source/PID/HTTP confirmed and Node/Static inventories,
  publication, owner policy/token and protected services unchanged.
- Mac [after observation](https://github.com/MichalMatu/local-agent/commit/b77d37d81dc734d3cb63de426663599b0be947a4):
  12/12 views at the exact live SHA (sites, add website, Static overview,
  Node overview; three viewports). Both catalog APIs HTTP 200, shape PASS;
  zero JS errors, failed requests, overflow, tab overlap or unlabeled
  controls. Static catalog card is 32px shorter at all three widths.
  Three existing raw 16px checkbox-glyph flags on Add website are not
  measurements of its surrounding label. Screenshots remain private.
  Live capture did not click HTTP verification; successful and unsuccessful
  readback, stale-response handling and absence of duplicate messages were
  checked in fixture tests. No full-product QA or owner visual approval.
- Additional source-wide textual inventory returned 40 matches, not 40
  confirmed defects. Node plan refresh and legacy log acknowledgements
  merit subsequent review with their consumer semantics; retain meaningful
  lifecycle, ownership, readiness and backup messages. This is not a
  blanket removal of notices or a completed migration of other modules.

Owner review: <http://192.168.0.16:18878/hosting> on trusted LAN.
The owner has since accepted this reference for the next Overview slice.
Historical documentation-only closeout; no panel restart.

## 29 November — master Refresh and automatic Hosting reads (historical, superseded by compact HTTP feedback follow-up)

**READY_FOR_ACCEPTANCE — scoped technical PASS; renewed owner visual review pending.**
Verified A8 live source: `5adcbedf442e1918eada2d39debb424bf5488042`.

- Dedicated Static and Node Traffic/Logs load on active tab entry and
  refresh through the existing route-owned master Refresh; no polling.
  Redundant standalone log, traffic and release refresh controls are removed.
  Embedded legacy consumers retain their explicit controls. Node syntax
  success feedback is local to the build card with reserved space, not
  a page-level message. Existing mutation guards remain in effect.
- A8 master-refresh candidate `9a9b1d8`: [QA](https://github.com/MichalMatu/local-agent/commit/522f25d2e94f07b785c96284d52dabdf0b380d5a)
  5/5 checks, 27/27 UI files, budgets PASS;
  [build](https://github.com/MichalMatu/local-agent/commit/b9a3a62e62a328befdabdd858a5e73ab248ff183)
  and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/3d724e9d7b28adc546a1fe76c7f7633b67dd35d5) PASS.
  Mac [Node 24/24](https://github.com/MichalMatu/local-agent/commit/656d7cfaece78027828a672445b37f737463b1fe)
  and [Static 21/21](https://github.com/MichalMatu/local-agent/commit/4cc5797f4d14a2140f8a71c9aa053b001aa68014)
  rendered; both Traffic tabs revealed 28px-high range buttons.
- Shared Traffic range buttons now use the native default size at
  `5adcbed`. A8 [QA](https://github.com/MichalMatu/local-agent/commit/b28a862d69b8ed31584201d5acfe405f70b27931)
  4/4 gates, 24/24 UI files and budgets PASS;
  [build](https://github.com/MichalMatu/local-agent/commit/06b5892087b7126140650442d3dd09936e49d068)
  and [guarded deployment](https://github.com/MichalMatu/local-agent/commit/6ab5a79da665a5237bbf88a5974626b3deb03fd5) PASS.
  Live SHA/PID/HTTP verified; existing Node/Static inventories, publication,
  owner policy/token and protected services unchanged.
- Mac [Traffic 6/6](https://github.com/MichalMatu/local-agent/commit/9de343b24d0dbd555ce3750292c7bcf7f32caee1)
  at final live SHA: zero small-control flags. [Remaining pages 30/30](https://github.com/MichalMatu/local-agent/commit/d39cc225493778399d4f57ba13bc26801e1078ed)
  at final SHA rendered. Combined scope: 75/75 combinations, plus six
  targeted rechecks across two qualified SHAs, not a fresh 75-view run
  at the final SHA. Zero JS errors, failed requests, horizontal overflow,
  tab overlap or unlabeled controls; catalog API status/shape PASS.
  90 screenshots stayed private on Mac. 15 pre-existing raw checkbox
  glyph flags remain across Node build/deployments, Add website and logs;
  not measurements of the surrounding clickable labels.
- Five document-fallback page transitions took 9.8–12.3s including
  harness overhead; SPA page transitions 0.7–1.4s. Investigate before
  claiming responsiveness. No full product regression, coordinator
  inspection of screenshot pixels, manual owner acceptance or real
  customer mutations. The live Lab is observational; explicit master
  Refresh interaction and stale/error scenarios are qualified by fixtures,
  not live button clicks.
- Remaining global read-control inventory: 24 textual matches (including
  non-button status text and legacy controls), not 24 confirmed duplicates.
  Autostart has separate boot and combined boot/runit refresh controls;
  Runit inventory also has its own refresh. Audit route ownership, busy
  states, request races and active selection before consolidation. Preserve
  explicit source imports, diagnostics, SQLite selection and private
  scoped reads until their semantics are verified. Do not remove
  lifecycle/write guards. No other module migration has been qualified.

Owner review: <http://192.168.0.16:18878/hosting> on trusted LAN.
Await renewed owner visual acceptance before propagating this reference
to another module. This is a documentation-only closeout; no panel restart.

## 29 November — owner feedback: Hosting density and information cleanup (historical, superseded by master Refresh follow-up)

**READY_FOR_ACCEPTANCE — scoped technical PASS; renewed owner visual review pending.**
The owner rejected the preceding visual candidate because of uneven card gaps,
a differently styled history disclosure, inefficient summary layout and
redundant diagnostic messages. Current deployed source:
`7388659a36978ee66b88bea0d7e401f3e17ce67e`.

- Shared Static and Node workspace panels now match the shell's 16px mobile
  and 24px tablet/desktop card spacing. Node runtime status, port, release
  and lifecycle actions share a wrapping row. Runtime history uses a native
  Card and Collapsible; release inventory uses one card title/action and
  inline release metadata. Rollback approval is grouped with its actions;
  when no verified previous release exists, display that state instead of
  unusable actions. Preserve approval, ownership and runtime checks.
- Host diagnostic success sentences are removed at their emitters; actual
  tool versions, registry counts, loading and errors remain in Diagnostics.
  The original QA failure was an assertion for the removed success sentence
  ([aac842f](https://github.com/MichalMatu/local-agent/commit/aac842fcf794f62a168583b74e793cf21772b31c)).
  The revised test asserts actual versions, absence of the redundant text,
  and the unchanged action serialization contract.
- Exact-source A8 QA [dd05fb4](https://github.com/MichalMatu/local-agent/commit/dd05fb4aec3fc748c00af0a31ae76b39839bab63):
  5/5 gates, 31/31 affected UI files in seven batches and code budgets PASS.
  The previous 54-file aggregate applies to the prior source, not a new
  complete aggregate at this SHA. Build
  [727bd7a](https://github.com/MichalMatu/local-agent/commit/727bd7a7637378c016bc6d48ddfa710b1cb49517)
  and guarded deployment
  [e758283](https://github.com/MichalMatu/local-agent/commit/e758283c2831eb8496c4ea838978b40743e1f951)
  PASS. Runtime owner/HTTP/source readback verified; existing projects,
  Static inventory, publication, owner token/policy and protected services
  unchanged.
- Mac read-only after checks:
  [Node 24/24](https://github.com/MichalMatu/local-agent/commit/4f1397d1b6868e113c674db393dd977304aeca30),
  [Static 21/21](https://github.com/MichalMatu/local-agent/commit/c52348d854132aa5828753f47de76ccf0cd65ccd),
  [pages 30/30](https://github.com/MichalMatu/local-agent/commit/7364b14280fed3a97a0bf80adc8d54cf921e28d8).
  All 75/75 views rendered, both inventory APIs HTTP 200 with valid shapes,
  zero JS errors, failed requests, horizontal overflow, tab overlap and
  unlabeled controls. Measured Node Deployments four cards have matching
  surfaces and 16/24/24px peer gaps; all seven Static tabs have the same
  peer gaps. The 15 raw small-control flags remain native checkbox glyphs
  within larger clickable labels; no new flags. 80 private local screenshots
  including extra observations, metadata only transferred.
- No new CSS, real customer mutations, full product QA, production timing
  benchmark, manual screenshot inspection by the coordinator or owner
  visual acceptance is claimed. Diagnostic read actions verified by
  fixtures, not by invoking live diagnostic buttons in the capture.

Owner review: <http://192.168.0.16:18878/hosting> on trusted LAN.
Do not begin another module or propagate this candidate reference before
owner acceptance. This documentation-only closeout does not deploy or
restart anything.

## 29 November — Hosting reference module (historical, superseded by owner feedback)

**Historical technical PASS — subsequently reopened by owner feedback.**
The owner requested a full Hosting re-audit before using it as a reference
for other modules. Runtime and test source:
`0b5062944f26cf0188036b817293dddbe534350c`. This section supersedes older
Hosting-specific open geometry and aggregate regression items, not the
remaining whole-product UX gates.

- Scope: 25 routes/tabs (five menu screens, two create forms, seven Static
  detail tabs, eight Node detail tabs, Node backups/diagnostics and legacy
  cross-project logs), at mobile, tablet and desktop. Baseline 75/75
  observed; final 75/75 rendered. No JS errors, failed requests, horizontal
  overflow, tab overlap or unlabeled controls. Both inventory APIs
  returned HTTP 200 with valid shapes.
- Corrections: legacy logs use StandardPageLayout, native cards and one
  route-owned toolbar refresh, retaining scoped log refresh; standalone
  Node backups no longer nest cards; Node release and SQLite browse
  buttons use default sizing. No new CSS or intended business behavior
  changes. Regression tests cover logs composition and backups.
- A8 changed-source QA
  [3089842](https://github.com/MichalMatu/local-agent/commit/3089842c52e756f8fcb2c0b9494c57ea9b169158):
  5/5 checks, 19/19 UI test files, code budgets PASS. Aggregate Hosting
  fixture regression
  [f66ac344](https://github.com/MichalMatu/local-agent/commit/f66ac3446a7314a1acb223d31dfc1070547536f8):
  36 additional files, 273/273 tests, 8/8 batches. Together 54/54
  distinct in-scope files (18 previously qualified plus 36 additional);
  one additional changed-gate file outside that scope also passed.
- A8 build
  [315b8e7](https://github.com/MichalMatu/local-agent/commit/315b8e76c69a70ced7d3670f526a381bc52d0f52)
  and guarded deploy
  [3a43c8f](https://github.com/MichalMatu/local-agent/commit/3a43c8f85e254fe2543974aaefa5d5fc913329f1)
  PASS. Project/static inventories, publication, owner policy/token and
  protected services unchanged. Panel ownership and HTTP verified.
- Final Mac read-only reports:
  [pages 30/30](https://github.com/MichalMatu/local-agent/commit/1557efddf3abaf64d329a8ed5e8d06f171dc3cbe),
  [Static 21/21](https://github.com/MichalMatu/local-agent/commit/f886acad51d6d1ee3cb0eb996d407e39b16d2b0d),
  [Node 24/24](https://github.com/MichalMatu/local-agent/commit/8f0147bb03361dd03e9da4b5dec224be750c7d45).
  Private local screenshots: 81 files including extra observations.
  The remaining 15 small-element observations are five 16px native
  checkboxes across three viewports, wrapped in clickable labels
  (40 or 44px minimum height in source). No remaining 28px button
  findings in captured states.
- Limits: read-only browser geometry and synthetic interactions are not
  a manual aesthetic review, exhaustive live-state action acceptance,
  real data mutation test or production performance benchmark. Advanced
  live read actions were not explicitly exercised in this capture.
  No whole-product aggregate regression or UX-07 completion is claimed.

Owner review: <http://192.168.0.16:18878/hosting> on the trusted LAN.
Retain the current module as a candidate reference; do not propagate
its composition to other modules or start another sprint until owner
acceptance. Documentation-only closeout does not change live runtime,
require a new build or restart, or authorize another audit.

## 29 November — scoped editor, geometry and loading closeout

**CLOSED_SCOPED**, not full UX acceptance. Last attested A8 runtime
`a0ee1cecc5c7d6355f22d76cb4a387abf8983f45`; guarded deploy receipt
`72b5ea95dd8054005506566f41e7bf6ab3ccbf47` PASS with inventories,
publication, token, policy and protected services unchanged. Latest
qualified lab source `173e5e344e354ebe6db6f840446dc371a555b6f7`;
A8 receipt `88cf896dd34c4fd4eb6aba00ead12020448efa9f` PASS,
32/32 tests across 12 lab files, 9/9 changed-source checks and code budgets.
The live-to-tool diff is lab/docs only; no runtime deploy for it.

- Shared editor/log presentation deployed earlier at `c69aa5f`; the
  Static Files HTML editor controls now use default button sizing.
  Paired Mac document capture `508e58e2817d268109aee4db5b91b213563b223e`:
  30/30 rendered, no JS errors, failed requests, overflow, tab overlap or
  unlabeled controls. Six small-control diagnostics are the two Node Build
  native checkboxes per viewport with larger clickable wrapping labels;
  Static Files went from one small-control finding per viewport to zero.
- Mac SPA receipt `e57129421ae85cd57d184fc824fa08c6a6b54c73` and loading
  receipt `e8e164c336373e7783f1b9467687ab194821f009` each rendered 30/30
  views without geometry or JS/request regression. Latest eight same-project
  desktop navigation observations 76–142 ms; two document loads 2380/2382 ms.
  Root fallback sampled for approximately 1.05–1.10 s, hosting skeleton for
  one/two samples; document DOMContentLoaded approximately 1.12–1.15 s.
  These are scoped DEV observations, not production benchmarks, per-viewport
  timing or proof of data-fetch completion. Logs/traffic read actions were
  not invoked. No runtime performance change justified by this evidence.
- Temporary Wi-Fi loss invalidated the initial postdeploy capture; owner
  restored Wi-Fi. Targeted read-only verification
  `8bb35d9ae44860ba99a49cc1e2773e7aae9e3f64` and subsequent complete captures
  succeeded. Do not replay the failed capture or modify gateway policy.
- Screenshots remain private on Mac; only bounded metadata transferred.
  Subjective visual coherence, remaining detail tabs, actual read-action
  loading states, full interaction/aggregate regression and production
  performance remain unqualified. Do not start another audit or sprint
  without agreed scope. Reverify main, live SHA and ownership on resume.

## 28 November — scoped technical closeout

Owner directed closure of UX-06 and the current work package, with no new sprint or visual audit until a separately agreed scope. **Technical closeout only; overall visual acceptance is not achieved.** Owner reported inconsistent cards, button positions and page compositions despite use of the shared template. This is an unresolved product defect, not a passed visual criterion.

- Last attested live runtime: `47fe02817e679472024b9ec59560b440e62512a7`, clean source and verified ownership, PID 16607/start ticks 48821333 at guarded deployment. Final quality-tooling QA source: `fc5301ec6a83b646e578005455de19a3fe528c00`. The runtime-to-tooling diff contains only two quality scripts and their test file; no runtime deployment or restart for those changes or this documentation closeout.
- A8 final tooling task `pockethost-a8-ux06-presentation-budget-qa-fc5301e-20261128-v1`: terminal PASS (receipt blob `e7c2c623345abd4eafc63f6ab81485afa1829cc0`), all seven exact-source checks, standalone code budgets, clean source and unchanged publication. Earlier two formatter-only failures remain historical; exact formatter diagnostic applied. No full aggregate regression was run at the final SHA.
- A8 final Runit release `pockethost-a8-ux06-runit-presentation-deploy-47fe028-20261128-v1`: PASS; project/static inventories, publication, access policy/token and protected services unchanged. Paired Mac LAN `pockethost-mac-ux06-runit-presentation-after-47fe028-20261128-v1`: HTTP 200, 12/12 rendered views, zero JS/request errors, overflow, tab overlap, tiny or unlabeled controls; 23 local screenshots, manual visual inspection pending. Do not equate these results with interaction or aesthetic acceptance.
- Incident: manual fast-flow initiated from the panel's own web terminal disconnected during restart and left the panel down on `d2f0983`. A8 read-only ownership checks and `pockethost-a8-recover-owned-panel-d2f0983-20261128-v1` restored the same clean source; read-only Mac LAN baseline passed. Subsequent independent guarded A8 release succeeded. Never initiate panel restart/deploy from its own web terminal.
- Closeout control snapshot `f99ee84012c7580ff714d6e3c5852ed19efa6121`: Local Agent idle; A8 task/result filenames matched 1125/1125. No current PocketHost task remains without a result on A8 or Mac. Historical unrelated Mac task anomalies and prior unknown N12 are not certified or replayed.
- No new UX-07, audit, feature, or hardware task is authorized by this closeout. Fresh owner agreement on visual-audit scope is required before resuming. Existing screenshots remain local; do not transfer or re-run them solely for paperwork.

## Original priority (historical; superseded by scoped closeout)

The Hosting follow-up is technically closed and accepted by the owner for the current stage. Overview migration is now authorized as recorded above. Earlier UX-05 and UX-06 scoped implementation/QA remain complete; whole-product visual acceptance is explicitly open. UX-01/02 are deployed; UX-03 and UX-04 retain unresolved shared presentation and real LAN review gaps. UX-07 and all further audits or features are deferred until the owner defines a new scope. Retain React, TypeScript, shadcn/ui, Tailwind and Lucide; no new framework or hosting features. S8–S12 and CF2–CF5 remain deferred with their original approval gates.

Baseline at live `af0b35a`: A8 read-only preflight PASS, 179 TS/TSX/CSS files, three CSS files, four literal `!important` declarations, 17 inline style occurrences. Node Projects 1117 lines, Runit actions 961, Static sites 397. Mac read-only Test Lab captured 26 screenshots across six routes; desktop 1440×900: zero horizontal overflow, JS errors or failed requests, 7 small controls on Sites, 5 on Deployments, 3 on Logs; Sites document height 1471 px. Geometry is diagnostic, not full functional acceptance. Use desktop 1440×900 for the visual before/after comparison; expand coverage only where needed. Preserve the exact live public session and protected services. Source QA/build/deploy on A8 only; Mac Test Lab only for authorized read-only browser captures.

### UX-01 — Static Hosting workspaces (ACTIVE)

UX-01A extracted the detail panel (catalog page 397 to 62 lines). Exact-source `8e43290a574ccb945e1258539ca668c71466fa8c`: `pockethost-a8-ux01a-qa-8e43290-20261125-v1` gate 6/6 and budgets PASS, npm build wrapper failed on PATH; separate `pockethost-a8-ux01a-build-8e43290-20261125-v1` direct Vite PASS. `pockethost-a8-ux01a-hmr-8e43290-20261125-v2` terminal PASS, panel and protected services unchanged, publication unchanged, source readback PASS, no restart. UX-01B route separation deployed at `9b57e8a0d5b8e7590e72ed64c1568f6f94edb7cf`. QA `pockethost-a8-ux01b-qa-9b57e8a-20261125-v1` retained 27 unchanged passed files and completed 8/8 remaining files; all 35 mapped files, checks and build PASS. `pockethost-a8-ux01b-hmr-9b57e8a-20261125-v1` terminal PASS, 3 route HTTP checks, publication and protected services unchanged, no restart. UX-01C `916801b1b83b206ef5f774a4538ff23945e8ccf8`: `pockethost-a8-ux01c-qa-916801b-20261125-v1` 5/5 static gates, 82/82 tests in 11 mapped files, budgets and Vite build PASS; `pockethost-a8-ux01c-hmr-916801b-20261125-v1` terminal PASS, three routes HTTP reachable, tab source readback PASS, unchanged panel PID/start ticks, protected services and publication. No restart.

- [x] Separate list `/sites`, creation `/sites/new` (dedicated sidebar item and list CTA), and single-site workspace `/sites/:id`; keep old deep links functional, route selection validated against owned inventory, correct back/refresh/not-found behavior.
- [x] Keep list concise: name, observed status, address and useful summary; no embedded create form or mutation-heavy detail panels. On verified creation navigate to the new stopped site; after verified deletion return to list. Prevent duplicate writes, stale results and unknown-outcome retries.
- [x] Organize detail by Overview, Files, Versions, Traffic, Public access, Logs and Settings; reuse existing hooks/components, preserve readback, lifecycle, release protections, public access and all existing features. No real-site mutation during QA.
- [x] Migrate route consumers and existing tests; add route isolation, deep link, invalid ID, success/failure and navigation regression tests. Exact-SHA scoped A8 gate/build and separate guarded DEV deploy/readback PASS.
- [ ] Desktop visual comparison at 1440×900: catalog, create form and seven tabs of a verified owned site. Mac Lab uses standing read-only consent pinned to exact live SHA per [Test Lab](TEST_LAB.md); its current fixed route aliases do not cover the new create/detail screens. Keep capture read-only (same-origin GET/HEAD, no form submits or site mutations), images private, compact geometry report only. Synthetic offline comparison completed at 0549783 (see UX-04); real owned-site LAN comparison remains open.

### UX-02 — Node.js Hosting workspaces (IMPLEMENTED)

Owner requested modular folders, a compact Node workspace and enforceable quality gates. Split catalog, creation, diagnostics, backups and per-project tabs; keep legacy project links. Route entry is limited to 120 lines, new view/state/action modules to 350 lines and the existing 24 KiB source budget. No reverse view dependencies or direct browser transport in view modules. Affected checks include budget tests and shared test-helper consumers. Scoped QA/build and guarded DEV deployment PASS at `47f4f1186d92665b2e0df560567a2d3a90acfa01`. No new hosting ingress.

- [x] Separate application list, creation/import and selected application workspace; group runtime, source/dependencies/build, releases, logs, traffic, data/SQLite and backup into coherent views.
- [x] Extract oversized controller/presentation responsibilities; preserve owner session, stale-response fencing, review/approval, staging, runtime and backup semantics. Test routes and cross-project isolation; QA/deploy/readback.

- [ ] Real owned-project LAN visual and interaction acceptance; synthetic create, detail and advanced workspace comparison completed at `1874a7f` (see UX-04).

### UX-03 — Shared UI foundations (ACTIVE)

Shared Test Lab geometry at `cc7af6f` now reports horizontal tab/panel overlap separately from document overflow, including bounded structural samples and gallery statistics. A8 exact-source regression `pockethost-a8-ux03-testlab-tab-geometry-qa-cc7af6f-20261127-v2`: format, syntax and 20/20 tests across seven lab files PASS; initial formatting-only hold corrected. Tooling-only change; no runtime deploy. Shared detector browser qualification `pockethost-mac-ux03-shared-tab-detector-browser-cc7af6f-20261127-v2` PASS: verified offline archives, 6/6 before views flagged overlap (including desktop), 0/6 after, zero document overflow, JS errors, unlabeled controls or write attempts. Initial desktop-negative expectation corrected; no detector code change. One small Overview control remains diagnostic. Remaining shared UI inventory and real LAN acceptance open.

Shared sidebar layout and global stylesheet cleanup deployed at `b8051992d4ea3640f06606d5bba01a11df965dd8`: 175/175 UI tests across 28 files, scoped Node, syntax, formatting, lint, types, budgets and build PASS. Removed four global `!important` rules. Read-only Mac geometry comparison: Dashboard, Projects and Network 9/9 rendered, no new overflow or JS/request failures. Network link target cleanup deployed at `cf29a0aa6ec94cba3858cb315beae49472d04eb5`; scoped QA/build PASS. Network 3/3 after-captures show zero small controls (previously two) and zero overflow. Existing projects, publication and protected services unchanged. Visual inspection, nondefault sidebar combinations and broader control inventory remain open; geometry does not substitute for visual or interaction acceptance.

- [ ] Inventory and consolidate existing shadcn primitives/compositions: page header and breadcrumbs, tables, action hierarchy, fields, status, empty/loading/error states, confirmations and accessible controls. Use Tailwind utilities and Lucide, not bespoke widgets.
- [ ] Unify control sizes, labels, icons, spacing and feedback; address measured small targets; preserve keyboard/focus behavior. QA/deploy/readback.

### UX-04 — Information architecture and noise reduction (ACTIVE)

Node workspaces at `1874a7f`: 36/36 synthetic captures before and after (12 routes/views, 390/768/1440px), zero JS errors, horizontal overflow or write attempts. Initial 18 inspected previews exposed mobile tab/panel overlap missed by overflow-only checks. Scoped shadcn tabs height/variant and responsive create form corrected. Exact-source A8 QA `pockethost-a8-ux04-node-workspaces-qa-1874a7f-20261126-v1` seven gates, budgets and build PASS; guarded deploy `pockethost-a8-ux04-node-workspaces-deploy-1874a7f-20261126-v1` PASS, exact live SHA and both inventories, token, policy, protected services and publication unchanged. After capture `pockethost-mac-ux04-node-workspaces-after-1874a7f-20261127-v1`: 24/24 tab views eight tabs, no overlap, 11px clearance; 11 selected after previews inspected including all eight mobile tabs. Private JPEG evidence `bb04d8b` before, `12f93ae` and `231459f` after. Raw images local. Synthetic only, no real LAN interaction acceptance. Hosting/Deployments final synthetic review completed below; next remaining shared UI inventory.

Static Hosting at `0549783`: synthetic Mac 30/30 captures before and after (catalog, create, starter, seven detail tabs; 390/768/1440px), zero page errors/overflow/write attempts. All 14 selected before previews inspected; six changed-state after previews inspected. Creation now has a visible name label, bounded form width and final submit; Overview distinguishes missing measurements from stopped state, with technical identity in Runtime details. Three new state regressions; exact-source QA `pockethost-a8-ux04-static-workspaces-qa-0549783-20261126-v1` six gates, budgets and build PASS. Guarded deploy `pockethost-a8-ux04-static-workspaces-deploy-0549783-20261126-v1` PASS, exact live SHA, both inventories, token, policy, publication and protected services unchanged. Private synthetic JPEGs `b540690` (four selected before), `f15aba3` (six after); full captures local. Scope: offline synthetic review, not actual LAN site or mutation acceptance. Subsequent Node comparison recorded above.

Dashboard compact layout at `c687a69`: exact-source QA `pockethost-a8-ux04-dashboard-qa-c687a69-20261126-v1` six gates, budgets and build PASS; guarded deploy `pockethost-a8-ux04-dashboard-deploy-c687a69-20261126-v1` PASS, live SHA exact, existing projects, protected services, token and stopped publication unchanged. Synthetic offline Mac basic/enhanced states at 390/768/1440px: six before and six after, zero page errors/overflow; four desktop/mobile previews per revision inspected. Visible page title, two-column mobile summary, full-width DNS metric and reduced empty spacing verified; Basic CPU unavailable state retained. Private JPEG evidence: `0bce40f` (before), `8670ea7` and `a1120d5` (after). Raw captures remain local. LAN still unavailable; synthetic visual PASS is not live telemetry, keyboard or interaction acceptance. Subsequent workspace comparisons recorded above.

Monitoring/Project Logs refined at `b3d9472`, with regression assertions updated at `ea25d2c`. Exact-source A8 QA `pockethost-a8-ux04-monitoring-logs-qa-ea25d2c-20261126-v2` passed all six gates, budgets and build; prior 36/38 result failed only two stale link-label assertions. Guarded deploy `pockethost-a8-ux04-monitoring-logs-deploy-ea25d2c-20261126-v1` PASS, source/readback exact, projects/protected services/publication/token unchanged; LAN gateway still unavailable. Synthetic offline Mac six captures per revision (390/768/1440px), zero page errors or document overflow, desktop/mobile visually inspected: visible headings, mobile process identity and details control in view, aligned telemetry, readable log wrapping and contextual refresh. JPEG evidence in private Local Agent commits `95307f9` (before) and `4711abc` (after). Scope: synthetic layout only, not live process or log interaction qualification. Next: remaining workspace routes; retain live LAN acceptance gap.

Services/Workloads at `7730e62` and screenshot-driven heading/health refinements at `5fcabbe`: exact-source QA/build and guarded A8 deployments PASS. Offline A8 frontend-only bundles (empty env, no backend plugins) rendered five routes at 390/768/1440px on Mac with synthetic fixtures: 15/15 before and 15/15 after, zero horizontal overflow/JS exceptions. Desktop/mobile images inspected; visible page titles, stronger section hierarchy, concise guidance and rollback candidate ID inside disclosure verified. Services overview keeps same navigation. Baseline and after JPEGs in private Local Agent repo `.agent/artifacts/pockethost/visual-qa/{7730e62,5fcabbe}/` (commits `2f917ba` and `6a1f071`); do not copy real user data. Runit inventory intentionally unavailable in fixture; real health/interaction states and LAN visual acceptance remain open. A8 loopback/ownership/protected services/project/publication readback PASS; gateway bind absent. Subsequent Monitoring/Project Logs review is recorded below. Do not re-run already qualified synthetic capture merely to advance the queue.

Hosting/Deployments layout at `1efa081` passed exact-source QA/build and guarded DEV deployment. Two synthetic desktop previews informed the refinement at `a38571c`: status adjacent to project name, action hierarchy, technical release IDs in disclosure, desired-state mismatch retained. Exact-source QA/build/deployment PASS at `a38571c`; 20 local after-captures, 12/12 rendered with no JS/request failures, overflow or small controls. Final synthetic image inspection at `1874a7f` PASS: Mac task `pockethost-mac-ux04-hosting-deployments-1874a7f-20261127-v1` nine captures (Hosting with readiness, Deployments collapsed and expanded history, 390/768/1440px), zero overflow, page errors and blocked writes; six desktop/mobile previews inspected. Readiness and both history disclosures rendered; no further layout change identified. Private evidence `d420a70`; raw images local. Real LAN acceptance remains open. A8 loopback remains reachable and exact source verified; LAN gateway bind absent and wlan0 IPv4 not reported by the read-only probe. Mac TCP probes failed. Do not treat geometry as aesthetic acceptance or repeat passed QA. Restore visual access only within the existing owner-approved network policy.

- [ ] Review every reachable screen at desktop 1440×900, including selected Node project and advanced sections; identify duplicate labels, descriptions, cards, inventory and navigation across Hosting, Services, Dashboard and Monitoring.
- [ ] Keep each screen focused on one task, one main action where meaningful; move technical IDs/PID/ticks into diagnostics. Consolidate duplicated presentation without removing distinct independent routes or essential warnings. QA/deploy/readback.

### UX-05 — CSS and template cleanup (CLOSED_SCOPED)

- [x] Inventory CSS imports, selectors, important modifiers, inline styles and template leftovers; remove unused App.css and circular transition CSS/hook after reference and bundle checks. Guarded releases `1bf7793` (Command UI), `c263327` (CommandItem), `1ad8e6f` (template CSS), `9217a50` (direct theme), `b98ed89` (transition deletion) and `e3a8a20` (theme swatches) passed scoped QA/deploy. Earlier Command receipt accounting HOLD was superseded by independently diagnosed immutable receipts and terminal guarded deployment; original failure preserved.
- [x] Technical inventory: one global stylesheet, no literal CSS important declarations; eight existing important utility tokens confined to shadcn badge/sidebar/tooltip primitives. Nine JSX inline style occurrences: color-picker and theme swatch colors, two chart color bindings, three sidebar variables, toggle-group spacing and BaseLayout template variables. Preserve these bounded exceptions; arbitrary utility candidates are not a count of proven defects. Global theme tokens, base styles and route-progress animation remain.
- [ ] Overall appearance and shared composition acceptance deferred, not passed.

### UX-06 — Module boundaries and enforceable quality (CLOSED_SCOPED)

- [x] Projects workspace split previously; Runit actions split `b7c9e45`, health `0486bc0`, System page `d2f0983`, Runit presentation `47fe028`. Scoped source gates/build and guarded releases passed. Runit actions 962 to 272 lines, health 672 to 278, System page 596 to 118; presentation split from action/data logic without intentional behavior changes. Paired read-only LAN checks passed within their scopes.
- [x] Post-refactor A8 inventory `pockethost-a8-ux06-style-ast-module-recheck-47fe028-20261128-v1` PASS (blob `308b4e0d9cb66ec18176de9652cf1cd014b20062`): 216 source files scanned, 142 files in duplication scope, 3492/136311 tokens duplicated (2.56%, down from 2.84%); no app TSX view above 500 lines. Existing app views above advisory 300-line target: Shizuku 495, Local Agent 449, site detail 370, full files 344, Node data 339, observability 317, package manager 306. Owner stopped further refactors; retain these as explicit remaining improvement candidates, not failed cap violations.
- [x] Quality scripts and regressions at `fc5301e` enforce existing browser/module and byte budgets plus 500-line app view cap, advisory 300-line reporting, single stylesheet, no literal CSS important, bounded exact important-token and per-file JSX inline-style allowances, and duplication below 3%. Duplication is lexical exact repeated 50 non-trivia TypeScript scanner token windows, union coverage, nonoverlapping same-file matches; scope app and non-primitive components, excludes tests/theme data/vendor primitives. Inline limits are counts, not proof of semantic necessity; CSS/token checks are scoped heuristics, not a visual design-system gate. No generated/theme preset files counted as views. Exact-source 7/7 gate and independent budgets PASS. No panel runtime change from tooling commit.
- [ ] Full aggregate current-source regression and broader interaction/visual acceptance belong to deferred UX-07; no claim of comprehensive product acceptance.

### UX-07 — Visual and regression closeout (DEFERRED BY OWNER)

- [ ] Repeat desktop screenshots of all reachable routes and relevant read-only detail states; compare before/after, inspect visual hierarchy, empty/error/loading states, keyboard/focus, control geometry and overflow. Zero unexpected console errors and failed requests; do not infer interaction PASS from screenshots.
- [ ] Exact-SHA affected and aggregate regression gates, final guarded DEV deployment/readback, updated handoff/quality evidence and owner visual acceptance. No unrelated host changes. Record remaining exceptions and defer further feature work until closure.
