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

The dated overview/hosting iterations are historical; full evidence in [immutable original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — Overview deduplication qualified; next Services slice authorized

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — Overview cards-first migration qualified (historical; deduplication qualified above)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — Hosting accepted; Overview migration authorized (historical scope; qualified above)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — compact HTTP feedback and Static Hosting footer cleanup (historical evidence; Hosting accepted above)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — master Refresh and automatic Hosting reads (historical, superseded by compact HTTP feedback follow-up)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — owner feedback: Hosting density and information cleanup (historical, superseded by master Refresh follow-up)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

## 29 November — Hosting reference module (historical, superseded by owner feedback)

Historical; see [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/VISUAL_COMPOSITION_STANDARD.md).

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
- **Security and platform:** /security (access controls), /security/network (LAN access), /settings/platform (contextual platform screen); /agents. Theme modes are available in the global header only.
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
