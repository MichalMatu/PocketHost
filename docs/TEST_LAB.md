---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Manual read-only Mac screenshot and API lab for A8 private-LAN DEV panel
---

# PocketHost Test Lab

Tooling reference only during the current owner migration cutline; no fresh broad observation or development/test-lab expansion unless needed for the exact accepted migration outcome and permitted observer scope. [Sole queue](NEXT_STEPS.md#resume-here).

Private owner-only development tool: **observe → screenshot → diagnose → edit → guarded A8 deploy → repeat**. It is not part of the hosted panel, does not start a service, scheduler, browser daemon or GitHub Action.

## Isolation and permissions

- **MacBook Local Agent**, verified by existing private Git host+installation task results, may run a _one-shot read-only_ capture under standing owner consent, pinned to exact 40-hex **verified A8 live** PocketHost source SHA, route names and GET API scope. No Mac source/build/UI test suites or Android device operations. The task must explicitly name the approved scope.
- **Samsung Galaxy A8 Local Agent alone** handles all builds, DEV releases and project tests. No change to the A8 `code → deploy → verify` guard, protected services, existing UX or panel routes.
- A capture creates screenshots and a local HTML gallery under `.test-lab/` (gitignored). They are not pushed to the public GitHub repository or private Local Agent task results. Agent results should return only compact JSON summary. A screenshot can contain sensitive private-LAN data: select, redact and authorize any later transfer individually.
- Chrome uses one new temporary browser context per capture run (no saved cookies or credentials). It uses one browser page, follows same-origin React Router sidebar links for subsequent routes (with bounded fallback), then resizes that same page for mobile/tablet/desktop screenshots. This reduces repeated Vite module downloads on A8. The lab refuses WAN/public origins, cross-origin requests, custom routes, arbitrary URL queries and all browser-initiated HTTP writes (non-GET/HEAD requests aborted). GET response bodies and browser console text are never included in task output.
- Do not assume a successful screenshot confirms that a button works, or a running process is HTTP-ready.

## One-shot manual invocation

The Mac already has Google Chrome; `playwright-core` is a separate, opt-in dependency. Installation must be separately approved. No package install is performed by this runner.

```sh
node scripts/test-lab/capture.mjs \
  --base=http://192.168.0.16:18878 \
  --sha=<owner-approved-exact-40-character-source-sha> \
  --routes=dashboard,sites,projects \
  --api=host,network
```

Use **only** with an explicit exact-live-SHA scope under standing owner consent. `--base` is passed at execution time (not hardcoded). Default routes: `dashboard,sites,projects`. Allowed routes are the fixed aliases in `scripts/test-lab/artifact-names.mjs`; arbitrary route URLs and queries remain prohibited. Allowed GET API selections: `host,network,sites,projects,python`; no API probes by default. The fixed detail aliases below explicitly require an owned-inventory GET. Fixed viewports: mobile 390×844, tablet 768×1024, desktop 1440×900. Override Chrome binary with `POCKETHOST_LAB_CHROME` only on the selected Mac.

Output: private PNG files, `report.json`, `index.html` contact gallery, and one bounded stdout JSON receipt. Reports record navigation HTTP, React rendered-state, page/console/same-origin-failed, canceled, and deliberately blocked request counts, viewport overflow, and requested GET status, latency, MIME, JSON validity and response-shape checks; they deliberately omit response bodies, secrets and raw error text.

For a matching shared Command UI comparison, opt in with `--routes=dashboard --command-search=true`. The Lab opens only the page-search dialog, captures the dialog at the three fixed viewport sizes, records text-free geometry, and closes it without choosing a command. Images remain local. A missing dialog capture is an optional capture error and cannot establish visual acceptance.

## Selected thumbnail review via private Git task result

The Mac Lab can also produce an **explicitly requested**, JPEG-compressed, bounded preview from one already captured screenshot. Command `node scripts/test-lab/preview.mjs --run=<capture-directory-name> --shot=dashboard-mobile.png`. The reviewed run and screenshot names must be approved separately before publishing image bytes to the **private** Local Agent result (never the public PocketHost repository). The preview is a deliberately downscaled image, not a pixel-level regression baseline; it may still reveal LAN details, so inspect/redact sensitive UI first. The helper refuses symlink escapes, arbitrary filenames and files above its output byte cap. It does not modify the hosted application.

## Next stage: safe API writes (not yet implemented)

Inventory exact existing settings endpoints and ownership semantics before making an API write adapter. Start only with an **isolated owned DEV fixture** and a tiny per-endpoint method/body allowlist. Each mutation requires separate authorization, expected source/initial state, independent readback and documented rollback. Never add arbitrary POST/PUT/DELETE, generic shell, or an action which may interrupt the LAN gateway, agent, SSH, protected services or off-device backups. A test result is not a deployed change.

**Verified 19 November:** Mac Lab one-page SPA capture at tool source `c762ec3` and A8 live `f8ab416` produced **9/9 rendered screenshots**, zero horizontal overflow and zero JS exceptions. API host/network returned HTTP 200 with JSON and response-shape PASS. A later classified capture at `907b4af` also rendered 9/9; some subsequent runs were incomplete during transient LAN/module failures. Geometric inspection revealed small tap targets in the header and Hosting, subsequently addressed by A8 source commits `32ea32d` and `5351d88`. **Mac captures do not establish full interactive acceptance or source-level QA.** Test Lab API writes remain unimplemented.

**Post-deploy verified 19 November — A8 `5352c09`:** guarded A8 release **PASS** with HTTP 200, matching source/owner markers and protected services unchanged. Exact-source A8 syntax, format, structure, boundaries, lint and Node tests **PASS**. Paired Mac one-shot Lab `pockethost-lab-mac-vite-timeout-postdeploy-5352c09-20261119-v1` captured **9/9 rendered** Dashboard/Hosting/Projects views (390/768/1440px), **zero** horizontal overflow, tiny targets, JavaScript exceptions or failed same-origin requests. Both selected API probes returned HTTP 200 with valid JSON and expected shapes; one external request was deliberately blocked and seven requests canceled during navigation. The earlier lazy-import exception and pending Dashboard render did **not** reproduce in this bounded run. This does **not** prove all interaction flows or persistent reliability. The Mac report/screenshots remain local/private; no API writes occurred.

**SPA navigation:** `navigationMode=spa` with `status=null` is expected because an in-app route change makes no new document HTTP request. Use `rendered`, failed requests and console errors to assess that screen.

Geometry reports include up to 24 text-free tiny-control descriptors (tag/slot/icon, size and location). They exclude raw user text, hrefs and input values. These findings are **diagnostics**, not automatic proof of a WCAG violation.

**27 November — shared tab geometry:** tool source `cc7af6f` adds horizontal tablist/panel overlap detection even when document overflow is zero. The gallery and bounded receipt report affected captures; per-view samples contain only counts, booleans and pixel overflow, not IDs or text. A8 task `pockethost-a8-ux03-testlab-tab-geometry-qa-cc7af6f-20261127-v2`: format, syntax and 20/20 tests across seven Test Lab files PASS. No panel deployment. Browser qualification `pockethost-mac-ux03-shared-tab-detector-browser-cc7af6f-20261127-v2` terminal PASS on verified offline archives: Overview and Source at 390/768/1440px, six before views each flagged one tablist/panel overlap (99/55/11px respectively), six repaired views flagged none. Zero document overflow, JS errors, unlabeled controls or write attempts; one small control on Overview remains diagnostic. Initial v1 expectation incorrectly assumed desktop was unaffected; v2 corrected only the assertion. Images remain local, no real LAN or mutation acceptance.

## Scoped project detail observation (tooling candidate)

The capture runner adds fixed aliases: `siteoverview,sitefiles,sitetraffic,sitepublic,sitelogs`
and `nodeoverview,nodesource,nodebuild,nodetraffic,nodelogs`. Each alias is
resolved locally from the corresponding existing owned-inventory GET only
when exactly one valid project is returned. Empty, multiple or malformed
inventories produce an incomplete observation without navigating or taking
a screenshot of an unrelated project. The runner constructs only the
canonical project path and fixed tab query; arbitrary caller-supplied
IDs, paths and queries remain prohibited. It verifies the exact path,
query, workspace, selected tab and visible panel before capturing.
No action buttons are clicked and all existing network protections apply.

For an explicitly scoped audit of **multiple owned Static sites**, use
`--site-slot=1/2` (one-based slot / exact inventory count, each 1–8) with only
fixed Static detail aliases. The complete local inventory must match the declared
count and contain unique, valid Static IDs. IDs are sorted locally; no caller-supplied
ID, arbitrary URL or implicit fallback is accepted. Run each requested slot once
and report only slot number and text-free measurements. The default single-project rule remains unchanged. For Node.js, use the
same bounded count syntax `--node-slot=1/5` with only the fixed Node detail
aliases, never an arbitrary ID. Both slots sort exact unique valid IDs locally
and refuse a changed inventory. The `agents` alias resolves the canonical
Local Agent API tab and verifies its visible panel.
The legacy composition runner remains fixed to its original routes.

The private report adds `navigationReadyMs`, the elapsed time from the
start of navigation to the existing route-readiness observation, excluding
the fixed screenshot settle delay and detail inventory selection. It is
one navigation measurement reused across the three viewport captures,
not a per-viewport performance benchmark or evidence of all transient
loading frames. Missing readiness reports null. IDs and response bodies
stay local and out of the bounded task receipt.

This is a lab-only change: qualify the exact tool SHA with A8 source
tests before separately approving the read-only browser observation.
Do not restart the panel just to deploy capture tooling.

## Opt-in detail tab navigation observation

Use `--detail-spa=true` with the existing fixed detail aliases to compare
same-project tab navigation with document loads. Only a previously verified
ready workspace can select a different fixed tab in the same project, using
its exact accessible tab name. The first detail view and changes of project
still use document navigation. A failed tab click or route verification is
reported as incomplete, without silently retrying as a document navigation.
All existing origin and HTTP write protections remain in effect. The report
marks these measurements as `navigationMode=detail-spa`; they measure
workspace readiness, not completion of every asynchronous data request or
all loading frames. The default capture behavior is unchanged.

## Opt-in loading marker observation

Add `--loading-observation=true` to a scoped capture to sample visible
root fallback, route progress, hosting skeleton and traffic-loading markers
at nominal 50 ms intervals from document initialization or in-page navigation
start through the existing readiness and screenshot settle delay. Sampling
stops on completion or after at most 20 seconds / 401 samples. Reports store
only fixed marker names, counts and first/last sampled offsets; no DOM text,
URLs or response bodies. Document timing is the current document's Navigation
Timing entry (not a new navigation on SPA transitions). This is diagnostic,
not proof of every transient frame, data completeness or production latency.
No explicit data-read buttons are clicked by this option.

**29 November qualification:** A8 tooling `173e5e3` passed 32/32 tests,
9/9 exact-source checks and budgets (receipt `88cf896`). Mac live
`a0ee1ce`, loading observation receipt `e8e164c`: 30/30 rendered views,
zero JS/request errors or layout regression. Eight same-project transitions
76–142 ms; two document navigations 2380/2382 ms. Root fallback visible
at sampled offsets spanning approximately 1.05–1.10 s. No explicit data-read
buttons clicked; no production performance or full interaction acceptance.
See the [handoff](HANDOFF_NEXT_CHAT.md) for scoped closure and remaining gaps.

## Hosting reference-module re-audit

The owner requested a complete Hosting composition re-audit before using
Hosting as the reference for other modules. Cover Add project,
Static and Node catalogs, both creation pages, Node backups
and diagnostics, all seven Static and nine Node detail tabs (including
Public access and Settings), and the dependent legacy Project logs viewer.
The added detail aliases are
`sitedeployments,sitesettings,nodedeployments,nodedata,nodepublic,nodesettings`;
`nodebackups,nodediagnostics` are fixed standalone routes. Use separate
bounded batches of at most 12 aliases. The opt-in `--composition=true`
records the existing metadata-only composition vectors alongside each
settled screenshot, including cards, headings, buttons, fields and tabs.
Compare equivalent semantic roles against the pinned composition contract,
not unrelated content sizes. No real data-read or mutation buttons are
added by this option. Keep screenshots and raw reports local; report only
bounded text-free geometry. A measured view is not owner visual approval.

## Refresh stability regression

The existing Playwright Core / Chrome Test Lab runner has a separate read-only
regression mode, with no dependency installation and no device writes:

```sh
node scripts/test-lab/refresh-regression.mjs \
  --base=http://PRIVATE-LAN-HOST:18878 --sha=EXACT-LIVE-SHA \
  --cases=shizuku-error,shizuku-diagnostics,network,sites,projects,phone,logs,sitetraffic,nodetraffic,sitepublic
```

The `nodebuild` case additionally covers Dependencies & build for the single
resolved owned Node project with a verified candidate. It requires both
review GETs to be recorded and replayed for that exact project in each
viewport, with both review statuses checked before and after the refresh.
An absent candidate, ambiguous inventory or missing review is unqualified.
The nine Node workspace aliases are also available as one bounded refresh
batch: `nodeoverview,nodesource,nodebuild,nodedeployments,nodelogs,nodetraffic,nodedata,nodepublic,nodesettings`.
Only fixed allowlisted cases are allowed. The browser records bounded same-origin
GET responses locally, then replays them with a 700 ms delay for every refresh
read. Shizuku 503 and traffic chart cases use deterministic local fixtures;
all other recorded data stays in browser memory. No real API writes or service
changes; all non-GET/HEAD and cross-origin requests are blocked.
The exact live SHA must be independently attested in the Mac task wrapper.
Mobile, tablet and desktop each sample stable card, heading, form, tab and
chart anchors on every animation frame, including after a click. A case passes
only with a completed replay, no removed anchors, maximum geometry change
of 2 CSS px, total layout-shift score at most 0.02 (including recent input),
no unrecorded scoped reads, browser exceptions or write attempts.
This is stricter than ordinary CLS, which excludes shifts shortly after input.
Results are counts/geometry only. A changed real data set, hard document
reload or unqualified baseline requires separate interpretation; this fixture
replay proves refresh stability, not real native Companion availability.
Source regressions (Vitest and Node detector tests) run on A8; the live
read-only browser geometry observation runs on the approved Mac Test Lab.

## Python Hosting observation

Use `--routes=pythonprojects,addpython --api=python` for the two fixed Python
catalog/create views and read-only catalog shape. Exact `runtime=python` query
and headings are verified; arbitrary caller queries remain refused. This
lab-only addition requires separate A8 tooling qualification; record tool SHA
and attested LIVE SHA independently, with no panel restart. Empty inventory
observations do not establish populated project-detail or interactive acceptance.

Python detail capture tooling `f95c13f59026c463f310cd4475cedd40a59d691e` adds fixed aliases `pythonoverview,pythonsource,pythondeployments,pythonlogs,pythontraffic,pythonbackups,pythonsettings`. The original witness used `--python-slot=1/2` or `--python-slot=2/2` with an exact trusted-LAN catalog containing two distinct valid Python IDs, sorted locally. The R4 qualification below generalizes the explicit slot to an exact bounded count. No caller-supplied IDs, mixed route batches, detail-SPA, writes or public origins. A8 focused tooling QA 4/4 PASS; no panel deployment. Mac results 27/42 views qualified at LIVE `67db7d6bd89ac5d7f74e64cc534168ebbb476c91`; remaining PhotoMap views HOLD on catalog reachability. Resume only after Mac LAN reachability is confirmed. Screenshots remain local.


## R4 exact inventory and GitHub route (23 December)

Tool-only candidate `60fc200b21b4f449a6fd5050ea9e8e8c66f03553` passed A8 original UX-LOCK 378/378, seven syntax checks, format, structure, lint and all three mapped Test Lab suites. The exact qualified seven tool/test blobs are published separately from the panel runtime. A8 LIVE `c5ce3fcb` is unchanged. For populated read-only detail audits, `--site-slot=1/7`, `--node-slot=1/5` and `--python-slot=1/4` are examples, not current inventory promises: use an exact declared count 1–8 and matching one-based slot only for its own fixed runtime route batch. Duplicate/invalid IDs, count mismatch, mixed selectors and arbitrary URLs are refused. Python still requires explicit trusted-LAN catalog and document navigation (no detail-SPA). The fixed `github` alias requires the exact /github route, empty query and GitHub heading. Current /deployments page is an intentional redirect to /sites; no duplicate standalone screenshot alias. Actual populated view capture is unqualified until an authorized signed-in observer can access the protected catalog; never bypass authentication or use owner credentials. No actual browser run or panel rebuild for this tool-only packet.
