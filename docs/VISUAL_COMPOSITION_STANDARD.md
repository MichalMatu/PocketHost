---
status: accepted
owner: product
last_reviewed: 2026-12-04
purpose: Single ShadcnStore-derived visual composition contract
---

# PocketHost — visual composition standard

**Cards-first standard accepted for the current UX scope on 4 December 2026.**
Use the accepted shared composition as the baseline for new owner-authorized work. The historical sections below preserve evidence and design decisions; their prior next-slice instructions do not reopen the accepted UX package. See the [current handoff](HANDOFF_NEXT_CHAT.md) for exact acceptance scope and limits.
This contract supplements [agent rules](../AGENTS.md), [Fast Flow](DEV_ITERATION.md),
[Test Lab](TEST_LAB.md) and [UX evidence](UX_EXECUTION_PLAN.md). Preserve business
logic, API, security, existing appearance configuration, hosted projects and
protected services. No parallel visual system, cosmetic wrappers or local
Tailwind replacements for CSS debt.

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

## Pinned reference and evidence

- Source: [d65a3e1](https://github.com/MichalMatu/PocketHost/tree/d65a3e118cbc8598234043593b41ad2ed41922fb).
  Last attested live runtime: 47fe02817e679472024b9ec59560b440e62512a7.
  Before the first-screen implementation, subsequent commits changed only
  docs, quality scripts and their tests.
  Fresh A8 preflight later confirmed the same live SHA, clean source and
  protected services baseline.
- Canonical reference: [ShadcnStore Dashboard Vite v2.0.0](https://github.com/shadcnstore/shadcn-dashboard-landing-template/tree/f12bbecb7e9f9df77c49e4d27b02433f110de0e8/vite-version),
  SHA f12bbecb7e9f9df77c49e4d27b02433f110de0e8. PocketHost import
  1f00063efb9922e6251727fcd053c38f6bf06d90, matching package identity and
  dependencies and matching Button/Card implementations corroborate this
  reference. Exact original upstream import metadata was not independently
  located. Preserve the MIT notice; no upstream-main tracking, reinstall or
  import of demo features/dependencies.
- Reuse terminal A8 audit pockethost-a8-ux03-component-composition-inventory-47fe028-20261128-v1,
  private receipt commit 939eea7d9801ac7899d45c6103a7121ebca4e4b2:
  read-only PASS, exit 0, clean source. 109 TSX files, 22 BaseLayout,
  247 Button, 58 Card, 53 CardHeader, 53 CardTitle, 56 CardContent,
  27 CardDescription, 1 CardAction, 99 Badge, 25 Input occurrences.
  Static counts, not rendered controls or exhaustive semantic coverage.
- Five wrappers: 11 space-y-4, 5 flex gap-5, 4 space-y-5, 1 flex gap-4,
  1 no section gap. Button sizes: 203 default, 32 sm, 8 lg, 4 icon.
  Variants: 176 outline, 34 default, 27 dynamic, 6 ghost, 1 secondary,
  2 destructive, 1 link. Differences need semantic review, not blanket bans.
- Do not repeat unchanged source audit. Existing synthetic and LAN captures
  are bounded evidence, not complete cross-page visual acceptance.

## Root causes

- **BaseLayout:** Verified source divergence: Original visible title replaced with sr-only; vertical padding/gaps compacted Migration: Restore one shared visible title and layout-owned gutters; remove local duplicates as consumers migrate.
- **/hosting:** Verified source divergence: aria-hidden text-xl heading; space-y-5; outline/lg Refresh min-h-10 without icon; custom flex in CardHeader Migration: Canonical page slots, shared Refresh, native CardAction/Title/Description and inventory rows.
- **/sites:** Verified source divergence: Local h1, space-y-5, default outline Refresh with icon, custom bordered list Migration: Same header and actions; shared catalog rows/status.
- **/projects/new:** Verified source divergence: Back button precedes and displaces title; space-y-4; NodeRefresh separate; styled details/summary form Migration: Stable title anchor, shared Refresh, native Card/Field composition; preserve guards and context-specific disclosure.
- **Other routes:** Verified source divergence: Host metric padding overrides, multiple local heading patterns, Dashboard/detail/log overrides Migration: Classify semantic roles; consolidate shared appearance centrally. Functional grid spans and text wrapping are not inherently defects.

## Proposed canonical compositions

Upstream paths below are relative to the pinned Vite src directory.
Nominal pixels assume a 4px spacing unit and 16px root font. Measure actual
computed geometry in matching theme, sidebar and viewport. The upstream
itself has multiple heading styles (Account Settings uses 3xl); selecting
its BaseLayout 2xl as the single ordinary page heading is a proposed
PocketHost decision, not a claim that every upstream screen is identical.

- **Shell:** Upstream reference and contract: components/layouts/base-layout.tsx, components/site-header.tsx: SidebarProvider/Inset/SiteHeader, container/main; sidebar 16rem, collapsed 3rem, header spacing*14 Variants / migration / restrictions: Retain existing sidebar modes and navigation. No marketing/footer additions or page-specific shell.
- **Body:** Upstream reference and contract: BaseLayout gap-4 py-4, md:gap-6 md:py-6; px-4 lg:px-6; dashboard section gap-6 Variants / migration / restrictions: One owner for gutters and spacing; full-bleed table only with equivalent inner gutters. No duplicate padding or competing page-level gap.
- **Heading/actions:** Owner revision: no visible page title, description or decorative badges above the cards. Preserve one accessible sr-only h1. Start directly with native cards at the shared body anchor. Move necessary navigation, scoped actions and meaningful status into the relevant card; never discard functional controls, alerts or draft state.
- **Buttons:** Upstream reference and contract: components/ui/button.tsx already matches upstream: default h-8 (32px), gap-1.5, px-2.5, icon size-4; sm h-7, lg h-9, icon size-8. Variants / migration / restrictions: Primary default; secondary operation outline; contextual ghost; destructive only for danger; links for navigation. One SiteHeader Refresh icon button with accessible name, 40px target and route-owned callback; preserve busy/disabled semantics, state and scope. No browser reload, remount or blanket refresh of unrelated routes. Existing touch targets must not regress: approve one shared responsive variant if required, never page min-height overrides.
- **Cards:** Upstream reference and contract: components/ui/card.tsx matches upstream: rounded-xl bg-card ring-1 ring-foreground/10, card-spacing 4 (16px), sm 3 (12px); native Header, Title, Description, Action, Content, Footer. Variants / migration / restrictions: Header actions via CardAction, text-base medium title, muted description, native footer when needed. Compact only named composition. No per-page backgrounds, border, radius, shadow or padding.
- **Metric cards:** Upstream reference and contract: app/dashboard/components/section-cards.tsx: grid gap-4, sm two/xl four; numeric title 2xl/3xl, outline Badge in CardAction, footer Variants / migration / restrictions: Metrics only; upstream group gradient/neutral dark treatment, not for ordinary cards. Functional grid spans allowed.
- **Forms:** Upstream reference and contract: app/settings/account/page.tsx and components/ui/field.tsx: Card/Title/Description, form gap-6, Content gap-4, FieldGroup/Field/FieldLabel/Input/FieldError; input h-8 Variants / migration / restrictions: Single column on narrow screens; paired fields gap-4 where space permits. Common final submit slot, not beside input. Preserve existing validation and unknown-state logic. Proposed width inherited from page/card; bounded form variant only after review. Restore original Field primitives if absent; no state-library migration.
- **Lists/tables/filter:** Upstream reference and contract: app/users/components/data-table.tsx, app/tasks/components/data-table-toolbar.tsx, components/ui/table.tsx. Toolbar flex gap-4, filters gap-3, one column to md three. Variants / migration / restrictions: Existing actions only, aligned headers/status/actions, native search/input/select. Simple inventory list proposed as shared CardContent divided-row adaptation; keep semantic list. No new table features or custom per-page density.
- **Tabs:** Upstream reference and contract: components/ui/tabs.tsx: gap-2, native h-8, default muted or line variant Variants / migration / restrictions: One shared multirow workspace variant for Static/Node because overlap previously proven at all widths. Preserve wrap repair, focus, state/deep links. Exact variant subject to geometry review.
- **Dialogs/sheets:** Upstream reference and contract: components/ui/dialog.tsx, sheet.tsx, app/users/components/user-form-dialog.tsx. Dialog gap-4 p-4 rounded-xl, viewport minus 2rem, sm:max-w-sm; form example sm:max-w-2xl; sheet gap-4 header/footer p-4, side 3/4 and sm:max-w-sm Variants / migration / restrictions: Native slots, form-size variant when justified; unchanged keyboard/focus, confirmations. No bespoke overlay, modal radius or arbitrary widths.
- **Status/feedback:** Upstream reference and contract: components/ui/badge.tsx h-5 rounded-4xl text-xs; Alert rounded-lg px-2.5 py-2; Skeleton muted rounded-md Variants / migration / restrictions: Proposed normal/running secondary, stopped outline, failure destructive; unknown distinct and textual. Alert for actionable errors, native status region for progress, skeleton only where semantics permit. Empty: shared muted text and existing relevant CTA; no dedicated Empty component verified upstream. Keep all warnings, pending and unknown outcomes.
- **Themes/responsive:** Upstream reference and contract: Native tokens, BaseLayout and existing theme customizer Variants / migration / restrictions: Preserve modes, presets, radius and sidebar configurations; semantic tokens only. Mobile 390x844, tablet 768x1024, desktop 1440x900. No page-specific hex, fixed radius, new CSS or one-off breakpoints.

Owner authorized first-screen implementation on 2026-11-28; full panel
comparison subsequently informed the shared composition. Refresh and action links use original default size with a shared
40px minimum on narrow screens. Remaining product-specific choices are
reviewed during their individual migration. No new framework. Shared changes
must regress every affected consumer.

## Route/state inventory

Derived from current [routes](../apps/admin/src/config/routes.tsx) and
[navigation](../apps/admin/src/config/navigation.ts), supplementing the older
[screen map](NAVIGATION_MAP.md). This is a coverage register, not proof every
state has rendered. Enumerate conditional states from source and fixtures
before migrating each route. No real mutations for visual QA.

- **Overview:** /dashboard (basic/enhanced, telemetry/chart ranges); /observability (filters, sort, details); /host (inventory, unavailable).
- **First reference screens:** /hosting (both inventories, readiness, loading/empty/disabled/unavailable); /sites (catalog, capacity, empty/error); /projects/new (authorization, validation, pending/confirmed/rejected/unknown).
- **Static:** /sites/new (empty, ZIP/folder, starter); /sites/:id and legacy query (Overview, Files, Versions, Traffic, Public access, Logs, Settings; disclosures, lifecycle, not found and errors).
- **Node:** /projects; /projects/:id and legacy query (all eight tabs, runtime/source/release/logs/traffic/data/SQLite/backup, review/staging states); /projects/backups; /projects/diagnostics.
- **Hosting operations:** /deployments (both inventories and release histories); /runtime-logs (selection, search, empty/error/loading).
- **Services:** /services/runit is the single sidebar entry (observed/desired, owned/protected, lifecycle, autostart and manual health/recovery disclosures); contextual /services/cloudflare, /services/ssh, /services/mqtt and generic /services/:serviceId (known/unknown). Terminal local/SSH views mount only one interactive shell at a time. Compatibility aliases /services/autostart, /services/hosting and /services/health redirect to their canonical workspaces, not separate lab capture targets.
- **Agent:** /local-agent (Overview, Tasks & activity, Live console, Control, Diagnostics).
- **Tools:** /shizuku (apps/packages/permissions/processes/services/shell); /phone-settings; /packages (installed/available/filter/review); /files (browse/import/editor); /terminal (inactive/connected); /backups (archive/restore review).
- **Automation/settings:** /agents; /settings/platform; /settings/network; /settings/appearance (modes, customizer, sidebar).
- **Additional:** retired /owned-site and catch-all 404; redirects /, /termux, /system; global search, mobile sidebar, navigation loading/error, focus and dialog/sheet states.

Record route/state, reference, divergence, before/after capture IDs,
computed geometry/style vector, functional test evidence, exception or none,
owner review and status. Cover applicable viewport/theme combinations.
Reuse existing evidence only when runtime, state and scope match.

## Visual gates and enforcement

1. Before device work verify fresh main and actual live A8 SHA, ownership,
   clean checkout, PID/ticks, protected services, HTTP and rollback. Mac
   only read-only allowlisted Test Lab, exact verified source SHA. Private
   captures remain local. If current allowlist lacks necessary states,
   separately scope lab tooling; use synthetic fixtures for unsafe
   mutations and label evidence.
2. Capture a common style/geometry vector by semantic slots: title/body/back,
   page action group, Refresh, ordinary/metric card header/content, field,
   table/list row, tabs and panel. Measure bounding rect, font/weight/line
   height, margin/padding/gap, height/width, background/color/border/radius,
   alignment and icon dimensions. Return only bounded non-sensitive data.
3. Compare equivalent roles across routes at same viewport and appearance:
   title and body anchor relative to shell, action position where fitting,
   equal-role sizes and style, card internal spacing and form alignment,
   tab clearance. Compare deliberate responsive wrap rules, not content-
   dependent width/height. Proposed tolerance 1 CSS px for invariant
   geometry; normalized token/color equality. Exceptions must identify
   role, functional reason, source reference and scope.
4. Extend existing presentation gate with narrow AST checks for duplicated
   page headers, handmade page card surfaces, same-role Button overrides,
   and unauthorized style changes. Test positive/negative detector fixtures.
   Enforce migrated consumers first, expand each iteration, track remaining
   legacy findings. No broad regex bans on functional wrap/grid classes.
5. After approval: one screen at a time: Hosting overview, Static websites,
   Add Node.js application, then remaining routes. Inspect dependencies,
   implement common composition, separate A8 exact-SHA QA/build and affected
   regressions, guarded Fast Flow once, live readback, matching read-only
   Mac captures and cross-page comparison. Stop for owner evaluation before
   next screen. Unknown/guard failure HOLD, no replay. No panel-terminal
   restart. Fix shared defects centrally and regress migrated consumers.
6. Close only after all applicable states accounted for, exceptions justified,
   no parallel system, aggregate regression and live readback, and actual
   owner visual acceptance. Functional PASS, zero JS errors or zero overflow
   is not visual acceptance.

## Approval status

Read-only baseline: 27 allowlisted routes, 81 viewport observations, 110
local screenshots. Zero horizontal overflow, tab overlaps, JS errors or failed
requests; one small control on each Project logs viewport. Composition metadata
81/81: desktop first-visible heading vectors 13 (includes section headings),
Refresh 5, card title 4, card content 4, fields 7. Hosting title y=74 versus
Dashboard y=68, Refresh 40px without icon versus majority 32px with 16px icon.
Private receipts: pockethost-mac-visual-all-routes-baseline-47fe028-20261128-v1
and pockethost-mac-composition-all-routes-47fe028-20261128-v1. Screenshots stay
local; computed-style observations are not manual visual acceptance. Dialogs,
detail views and unobserved states still need qualification. Exact import
provenance remains unverified.

First Hosting change: opt-in shared layout, shared Refresh, native inventory
card slots and rows, operations card. Explicit Node readiness remains in
project Overview (existing Check live readiness), no automatic probe. Static
HTTP inventory remains unchanged. No changes to API or hosted data. The
original layout branch remains for unmigrated routes. Do not start the next
screen before owner reviews this one.

Owner decision 2026-11-28: accepted the deployed Hosting appearance at
38af56f2ee568191ff95d59cddf5d1ad0ca8927f, with a new cards-first requirement
for every page. The first revision removes Hosting's visible heading and
moves its existing read-only Refresh into SiteHeader. Migrate each remaining
route's existing refresh handler and guards individually; keep contextual
inspection and retry actions only where they represent distinct operations.
Routes without a safe refresh operation must not receive a fake reload.
Preserve the original legacy composition until each consumer is migrated.
Test mobile toolbar width, single Refresh, hidden page name, card anchors,
late requests, disabled state and unaffected navigation before rolling out.

Owner accepted cards-first Hosting at 42ab22e on 2026-11-28. Read-only LAN
receipt d37d2ee6: 12/12 views, zero detected layout or runtime errors;
first card y=72 mobile, y=80 tablet/desktop, no visible h1 or body Refresh.
Next slice: Static websites catalog only. Card action Add website retains
its existing guards; loading, error, pending creation and LAN warning stay
inside the card. Reuse InventoryList/InventoryRow without a Logs action.
The creation and detail routes remain legacy until individually migrated.
No API changes. Regress catalog error states, navigation, creation latch,
refresh semantics and existing Hosting before guarded deployment.

Owner accepted the Static websites appearance and authorized the next three
screens together: Node.js applications, Add application, Deployments.
Use the same cards-first body and route-owned TopNavbar Refresh. Catalog
navigation, owner access, pending/unknown create guards, and deployment
history remain intact. Node detail, backup and diagnostic routes remain
legacy in this slice; do not conflate separate scoped reads with Refresh.
Add the exact /projects/new route to the read-only Test Lab allowlist.
No real create or deployment operations are performed in visual inspection.

Owner approved consolidated Hosting navigation: Overview, Add project,
Static websites, Node.js applications, Deployments. Keep both creation
forms and their contextual catalog actions. Legacy cross-project log
viewer remains available from Monitoring; exact project log and deployment
links replace the global picker on Hosting. Static URL tab mapping retains
existing Versions semantics. The chooser has no remote data and therefore
no Refresh action. Remaining slice: unified detail/create composition and
log filters, without changing existing log access or mutation contracts.

## Hosting row and load stability sprint (2026-11-28)

Owner reported inconsistent project entry rows and transient input during
navigation. Source audit: Node access mode starts fail-closed as protected;
its token form must not render until the initial catalog settles. Keep the
existing owner checks and access mode unchanged. Use one HostingProjectRow
for static and Node catalogs and Overview inventory. Links remain links;
legacy guarded project selection remains a button. Preserve status and
metadata rather than pretending Node source readiness is runtime health.
Reserve loading space with non-pulsing HostingLoading placeholders in
Overview, catalogs, detail entry, Deployments and the legacy logs viewer.
Creation forms remain mounted; do not invent an intermediate form. No
changes to GET/POST contracts, source selection or hosted data. Backup and
diagnostic controls already remain mounted and gated; the owner input
fix also applies there. Validate pending/trusted/protected transitions with
controlled delayed fixture responses on A8; observe actual loading and
settled geometry in the read-only Mac Lab before acceptance. This is not
full detail/form/log composition acceptance; known legacy small controls
remain separately tracked.

## Project workspace composition (2026-11-29)

Both project types share ProjectWorkspace: native Tabs first, followed by
the project summary card (name, back action, status, lifecycle and project-level
feedback), then the active section. This supersedes the earlier card-first
order after owner review on 2 December. Services and Terminal use wrapping
route links; Local Agent and Android & Shizuku use controlled local tabs with
the same visual treatment and keyboard navigation. Navigation precedes cards.
Android boot belongs exclusively to Platform.
Keep card gaps at 16px on mobile, 24px at tablet/desktop. Place operation
results, errors and progress beneath their initiating controls in the same card.
Retain project-wide status in the summary; never duplicate operation feedback.
Use one separator between list rows and section boundaries. Short configuration
and event results stay visible; collapse collections only above four entries.
Do not duplicate menu links; preserve exact owning-project links.
Use StandardPageLayout and its single route-owned toolbar Refresh. Static
Deployments retains the existing Versions value and both deep-link aliases.
Use named cards for files, imports, releases, logs and settings; do not add
new business operations. Keep existing approval and stale-response guards.
Legacy technical disclosures and full form/component cleanup remain a
separate qualification slice. Actual browser loading duration and geometry
require before/after read-only Lab evidence; source QA alone is insufficient.

Dedicated Node Source, Build, Recovery, Data and Backup views use native
cards instead of a redundant outer disclosure. Build separates dependency
preparation from execution without changing the approval gates. Legacy
embedded workflow disclosures remain for existing consumers. Static create
uses one native card and toolbar refresh; runtime metrics and technical
details are visible in cards. No automatic new network or data mutations.

Dedicated Traffic and Public access tabs use native workspace cards and
the toolbar Refresh rather than individual read buttons. Read on active-tab
entry and refresh; hidden publication tabs do not issue requests. Embedded
consumers retain their disclosure behavior. Cloudflare publication and MQTT
protocol status read on entry and toolbar refresh. No new polling, publication,
or exposure.

Node and Static project editors share the native Textarea code composition:
monospace, fixed field sizing, responsive wrapping container and vertical
resize. Preserve existing row counts, labels, validation and draft ownership.
Project detail and cross-project logs share a bounded, wrapping preformatted
output surface; text, filters, empty/error states and read scope are unchanged.

## 2 December — refresh stability

Keep the last verified same-scope presentation mounted during an in-flight
read. Separate pending/failure state from presentation data and mutation
authorization. Use persistent RefreshStatus slots or existing card
descriptions instead of adding/removing feedback rows. Skeletons are for
initial loads without a prior sample; never swap a loaded chart or inventory
for a skeleton just because Refresh starts. Never show another project's
cached data, or enable operations from an unverified snapshot. Errors may
remove unsafe or unauthorized data after readback. Test same-data refresh
and unavailable responses with the Playwright geometry regression in
[TEST_LAB.md](TEST_LAB.md).
