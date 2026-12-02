---
status: active
owner: core
last_reviewed: 2026-11-29
purpose: V1 source acceptance, deploy boundary and safe future resume
---

# PocketHost — v1 handoff

- **Source:** `MichalMatu/PocketHost` `main`; G2-qualified runtime source `d2bacd081ad0879d49a08e3c7fd97789185ad6e4`.
- **G0–G2:** terminal `QA_PASS` on the paired Samsung A8 for `pockethost-a8-g2-final-core-d2bacd0-20261123-v1` and `pockethost-a8-g2-final-allui-d2bacd0-20261123-v1`. Historical UI **486/486** (two TSX exclusions corrected in Sprint 4F). Node **469 PASS, 1 SKIP**, line coverage **76.11%**; structure, docs, boundaries, budgets, Markdown, Prettier, root/admin lint, root/admin types and Vite build passed. Android hardlink SKIP.
- **Last device-attested DEV checkout:** `5aed383aa95280e17856536612d4ec0e6a22655e` (Overview deduplication technical PASS; owner visual acceptance pending). Re-verify fresh main and live SHA before future work.
- **Browser UX:** historical MVP acceptance does not apply to current visual coherence. Owner explicitly reported inconsistent cards, controls and positioning on 28 November. Hosting accepted for the current stage; whole-product visual acceptance remains OPEN.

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

Owner review: http://192.168.0.16:18878/dashboard and the two other Overview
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

Owner review: http://192.168.0.16:18878/hosting on trusted LAN.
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

Owner review: http://192.168.0.16:18878/hosting on trusted LAN.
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

Owner review: http://192.168.0.16:18878/hosting on trusted LAN.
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

Owner review: http://192.168.0.16:18878/hosting on the trusted LAN.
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

## Previously verified physical recovery and owned workflows

- Encrypted Node Restic backup/restore: `pockethost-a8-restic-node-backup-isolated-restore-20261117-v1` contains a nested **PASS** for one local snapshot and independent staging restoration of 10 owned files. Its outer postflight held on an overly strict unrelated Static inventory comparison.
- Independent read-only postflight `pockethost-a8-restic-postflight-owned-inventory-20261117-v1` was terminal **PASS** and confirmed 10 matching restored files, healthy Node and Static releases and untouched protected services.
- S1–S4 fixed owned worker lifecycle (create, start, health/logs, stop, archive, restore, retire) passed under `pockethost-a8-s1-s4-complete-owned-flow-396058d2-20261116-v1`.
- Scoped physical acceptance only; no loss-of-device or off-device credential recovery proof.

## Resume discipline

v1.0.0 is a frozen source tag, not a fresh deployment. Post-v1 development resumed 24 November. Do not resume the old night feature queue or repeat passed G2 solely because older documents show its earlier failures. The immutable N12 task `pockethost-a8-night-n12-dde5a04-qa-20261122-v1` is still UNKNOWN; do not replay it.

If later editing runtime code, first obtain fresh `main` and real A8 live SHA, run only approved non-destructive exact-SHA QA via the paired A8 Local Agent, and separately guarded-deploy/read back the new revision. Docs-only edits: Git commit only, no A8 build, test, service restart or deployment. Never use GitHub Actions, Codex or Work.

[Sprint 4](ROADMAP.md) closed: server adapters, runtime helper split, strict types, syntax-aware browser boundary and backup-session invalidation. Sprint 3 evidence: snapshot median 560.61 to 119.90 ms (-78.6%), 15/15 HTTP 200; static RSS and built UI experiments do not establish equivalent independent lifecycle or API/render behavior. See architecture. Public exposure, physical reboot, extended device endurance and off-device recovery remain separately scoped. Sprint 5 traffic analytics is deployed; existing Static and Node applications were not restarted, and their live snapshots are missing until their normal next start. Collection was proven in isolated real HTTP fixtures. Sprint 6 read-only SQLite Studio is deployed and qualified on isolated fixtures; no real application database was used for acceptance. WAL SHM coordination may change. Sprint 7 Application Starters is deployed. Deferred S8–S12: [upstream reuse](UPSTREAM_REUSE_STRATEGY.md) and [roadmap](ROADMAP.md).

## 28 November — scoped technical closeout

Owner directed closure of UX-06 and the current work package, with no new sprint or visual audit until a separately agreed scope. **Technical closeout only; overall visual acceptance is not achieved.** Owner reported inconsistent cards, button positions and page compositions despite use of the shared template. This is an unresolved product defect, not a passed visual criterion.

- Last attested live runtime: `47fe02817e679472024b9ec59560b440e62512a7`, clean source and verified ownership, PID 16607/start ticks 48821333 at guarded deployment. Final quality-tooling QA source: `fc5301ec6a83b646e578005455de19a3fe528c00`. The runtime-to-tooling diff contains only two quality scripts and their test file; no runtime deployment or restart for those changes or this documentation closeout.
- A8 final tooling task `pockethost-a8-ux06-presentation-budget-qa-fc5301e-20261128-v1`: terminal PASS (receipt blob `e7c2c623345abd4eafc63f6ab81485afa1829cc0`), all seven exact-source checks, standalone code budgets, clean source and unchanged publication. Earlier two formatter-only failures remain historical; exact formatter diagnostic applied. No full aggregate regression was run at the final SHA.
- A8 final Runit release `pockethost-a8-ux06-runit-presentation-deploy-47fe028-20261128-v1`: PASS; project/static inventories, publication, access policy/token and protected services unchanged. Paired Mac LAN `pockethost-mac-ux06-runit-presentation-after-47fe028-20261128-v1`: HTTP 200, 12/12 rendered views, zero JS/request errors, overflow, tab overlap, tiny or unlabeled controls; 23 local screenshots, manual visual inspection pending. Do not equate these results with interaction or aesthetic acceptance.
- Incident: manual fast-flow initiated from the panel's own web terminal disconnected during restart and left the panel down on `d2f0983`. A8 read-only ownership checks and `pockethost-a8-recover-owned-panel-d2f0983-20261128-v1` restored the same clean source; read-only Mac LAN baseline passed. Subsequent independent guarded A8 release succeeded. Never initiate panel restart/deploy from its own web terminal.
- Closeout control snapshot `f99ee84012c7580ff714d6e3c5852ed19efa6121`: Local Agent idle; A8 task/result filenames matched 1125/1125. No current PocketHost task remains without a result on A8 or Mac. Historical unrelated Mac task anomalies and prior unknown N12 are not certified or replayed.
- No new UX-07, audit, feature, or hardware task is authorized by this closeout. Fresh owner agreement on visual-audit scope is required before resuming. Existing screenshots remain local; do not transfer or re-run them solely for paperwork.

### Resume only on new owner scope

Read [UX execution plan](UX_EXECUTION_PLAN.md) for the complete technical evidence and deferred items. The UX-03 component-composition inventory was already executed read-only before the owner's stop instruction; do not expand or implement that audit without the newly agreed scope. UX-01/02 real detail-state interaction/visual acceptance, UX-03 shared component consistency, UX-04 remaining review, UX-07 aggregate regression and actual owner visual approval are open. Preserve standing QA rules, protected services and private evidence. No new feature sprints or deployments merely to align a tooling/docs SHA with the running panel.

## Previous CF1 closeout

**CF1 implementation CLOSED — do not replay.** See [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md). Final UX QA and no-restart HMR deployment are terminal PASS at `af0b35a`. Owner confirmed that the manually published public HTTPS site works; the active publication state and exact URL were unchanged by QA and HMR. Queue empty at closeout verification. No automatic publication/unpublish, independent external probe, real connector shutdown test, physical reboot or endurance certification is claimed. Leave the existing session intact. Any future external acceptance work needs separate scope and approval. CF2–CF5 and S8–S12 remain deferred until UX-07 closure; preserve their approval gates. Re-read fresh main, live checkout SHA, startup marker and queue before later device work. This documentation-only closeout does not change deployed runtime, run tests or restart the panel.
