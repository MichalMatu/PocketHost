---
status: active
owner: core
last_reviewed: 2026-12-11
purpose: Incremental public publishing for owned hosting projects
---

# Cloudflare publishing

The initial single-site CF1 was accepted within its recorded scope. The owner
has approved a static-only CF1 extension with independent publications and
compact status polling. CF3 is deployed with scoped mock QA and local readback;
owner real-account read and save/reload acceptance passed. CF2, CF4–CF5 and S8–S12 remain deferred. No real application
publication, package change or existing tunnel shutdown is implied by coding
or QA.

| Stage | Scope                                                              | Estimated difficulty | State                                             |
| ----- | ------------------------------------------------------------------ | -------------------- | ------------------------------------------------- |
| CF1   | Quick Tunnel without account, one static site, temporary HTTPS URL | Low                  | Closed — scoped implementation and DEV acceptance |
| CF2   | Owned runit enrollment, lifecycle and reconnect/readback           | Low–medium           | Deferred                                          |
| CF3   | Cloudflare account setup and scoped API integration                | Medium               | Accepted — scoped; UX follow-ups deployed         |
| CF4   | Named tunnel, domains/subdomains, routing and Node hosting         | Medium               | Deferred                                          |
| CF5   | Diagnostics, recovery and endurance qualification                  | Medium               | Deferred                                          |

## 11 December — owner-requested publication expansion (next after Recovery R01–R05)

The owner requests temporary and permanent public publishing for **Static,
Node.js and Python**, using the same existing UX and existing Cloudflare
account. This authorizes source analysis, implementation and fixture QA after
the current Hosting Recovery & Autostart scope and its completed handoff, not real DNS changes, public
publication, connector replacement or migration of existing domains. Earlier
deferral is superseded for this development scope only.

Current source inspection at `3ebd246`:
Static Quick Tunnels are deployed and accepted scoped. Node has a public origin,
detached worker/session, API and shared feature-local panel, but publishing
requires `POCKETHOST_ENABLE_NODE_PUBLIC_DEV=1` and verified execution/runtime;
real live enablement and public qualification have not been established here.
Python has no equivalent public publication adapter. Account inventory is GET
only; no named tunnel creation, DNS writes or persistent mapping implementation.
The earlier Pi Zero shared-tunnel design remains historical/design-only.

### Target architecture and implementation order

- CF2A / CF4A: reuse existing account setup; inventory zones and tunnels,
  verify required scoped Cloudflare Tunnel Edit and DNS Edit permissions for
  selected zones, and design one new PocketHost-owned remotely managed named
  tunnel on the A8. Do not adopt or modify existing Pi/S20 connectors or their
  DNS. Retain the independent Quick Tunnel workers and their current addresses.
- CF4B: common publication contract keyed by project kind and immutable ID.
  Reuse verified Static/Node public-origin adapters; add Python with exact
  owned release and runtime readiness. Temporary mode remains available for
  all three kinds after qualification. Dynamic application methods, bodies,
  streaming, redirects and WebSocket behavior need explicit compatibility
  tests; never expose admin, SSH, MQTT, arbitrary origins or release previews.
- CF4C: remotely managed named-tunnel routing and proxied DNS CNAME per
  selected hostname, via official API. One connector can route multiple
  projects and zones in the selected account. Read/validate collisions and
  existing ingress before mutation, preserve unrelated entries and DNS,
  record owned route/DNS identity, verify readback, rollback only owned
  changes on failure. No implicit overwrite or deletion of existing records.
- CF2B / CF4D: persistent connector and per-publication desired state using
  the existing runit supervisor and the completed recovery contract.
  Preserve stable hostname across panel/app/phone restarts, distinguish
  connector health, origin health and external HTTPS; no new scheduler.
  Stopping an app does not silently delete DNS or publish a different release.
- CF4E: identical existing Public access UX for all three runtimes:
  temporary address or own domain, selected Cloudflare zone, editable
  subdomain, full hostname preview, Publish/Unpublish, copy/open, observed
  state and error. Use Services → Cloudflare for account/connector overview.
  No additional menu or custom CSS; comply with immutable UX-LOCK.
- CF5: targeted fixture tests and guarded A8 rollout; real named-tunnel/DNS
  qualification only after approval of a disposable hostname and project.
  Test concurrent independent Static/Node/Python routes, public HTTPS,
  failure/rollback, stop/unpublish, restart and stable hostname; preserve
  unrelated public traffic. Physical reboot and migration of production
  domains retain separate approval gates.

Example only: `demo.example.com` (Static), `api.example.com` (Node),
`maps.example.com` (Python). No existing domain is selected or altered by
this design. A dedicated A8 connector avoids the extra Pi dependency and
does not reuse credentials from existing tunnels. Confirm its resource
cost during qualification. See [Cloudflare Tunnel API setup](https://developers.cloudflare.com/tunnel/get-started/)
and [routing](https://developers.cloudflare.com/tunnel/concepts/routing/).

## CF3 — accepted scoped, UX follow-ups deployed

Owner-approved account setup is available under Services → Cloudflare at initial deployment
`efc6d16ddc477b1615dddebbc8bc3ed90b106bab`. The existing account card supports explicit
Test connection, account/domain selection, Save, and confirmed local Remove.
Only fixed Cloudflare API GET requests list accounts, zones and non-deleted
tunnels; there is no remote creation, deletion, DNS change or Node publishing.
Page entry and Refresh read local configuration only. Tokens are masked,
stored in a mode-0600 file in a private sibling of Termux HOME/PREFIX, and
not returned by the account API. This is not isolation from other same-UID
programs or encryption at rest; use the trusted private LAN and a scoped token.

[Focused A8 QA](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf3-account-qa-efc6d16-20261205-v1.json) PASS (format, structure, boundaries, root/admin
types, three Node and two UI files, code budgets); [guarded deployment and local
readback](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf3-deploy-efc6d16-20261205-v1.json) PASS, UX-LOCK 84 paths, protected services unchanged,
live source exact, no repeated tests. At deployment the local account was unconfigured.

Owner browser evidence on 5 December: explicit Test connection returned one
account, four domains and two existing named tunnels. Save succeeded and the
owner confirmed that the account, selected domain and stored-token indicator
remained after browser reload. Actual read access and local persistence are
accepted within that scope; no remote mutation or independent stored-token
retest, device reboot, removal, full regression or admin lint is certified.
Eight mapped regression files were deferred. The owner's token has broader
read permissions than needed; least-privilege scope remains recommended.
CF4 and CF5 remain separate scope gates.

### CF3 follow-ups — deployed scoped

- [x] Add a Create API token link beside API Token, opening the official
      Cloudflare token page in a new tab; show the three required read permissions.
- [x] Allow saving account configuration without selecting a global domain.
      Domain choice belongs to each publication in CF4; preserve existing saved
      configuration and verify compatibility with the current optional zone field.
- [x] Distinguish successful connection test from persisted configuration:
      verified but unsaved, saved locally, and failed/unverified. Do not imply
      continuous remote connectivity from a previous test or local readback.

[Focused A8 QA](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf3-followups-qa-bf4194f-20261205-v1.json) PASS (format, admin types, backend and UI fixtures, code budgets, UX-LOCK 84 paths); [guarded deploy](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-cf3-followups-deploy-bf4194f-20261205-v1.json) PASS at `bf4194f0b8d8319cd23f79e7c925dce82fdef464`, local configuration still configured, protected services unchanged, no external account requests. [Before](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf3-followups-before-efc6d16-20261205-v1.json) / [after](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/macbook-michal/supervisor/cfea4cc3-b54c-4b6d-b9a6-758d12733e98/task-results/pockethost-mac-cf3-followups-after-bf4194f-20261205-v1.json) read-only visual measurements PASS at 390/768/1440; zero new small controls, overflow, overlap, unlabeled controls, JS or request errors. Two pre-existing small controls per viewport remain. Screenshots remain local; no manual pixel inspection, delayed-refresh visual measurement, full regression, admin lint or real post-change remote retest claimed.

The account-only save uses the existing optional zone contract; no backend migration, custom CSS, dependency or worker change. Owner review of the revised card remains pending. CF4 requires a new approved scope.

## CF1 multi-site MVP — accepted within recorded scope

**Owner functional acceptance: initially FAIL (5 December); live read-only diagnostic PASS.** Both Orbit and Between
show distinct assigned URLs; Orbit opens over HTTPS while Between returns
Chrome DNS_PROBE_FINISHED_NXDOMAIN. [A8 diagnostic](https://github.com/MichalMatu/local-agent/commit/ee8d2e3259be89676ccdec768bdda08e2565d4ea)
subsequently observed two independent connectors/configs/origins, both local
and public HTTPS HEAD 200 and DNS resolved. No session changed. This supports
a transient readiness delay but does not establish its exact cause. Prior
fixture QA and deployed limit readback do not prove two publicly reachable
sites. First inspect existing exact-owned sessions, loopback origins,
connector processes and DNS/HTTPS read-only; do not restart, unpublish,
republish or alter DNS to diagnose. The previous connector marked `url-assigned` on the URL log line before
edge readiness was proven. The deployed correction waits for a bounded
HTTPS HEAD readiness probe, with a 45-second deadline and an explicit
unconfirmed outcome retaining the assigned URL if verification fails.
The exact transient DNS cause remains unproven. Scoped backend/UI QA
passed at `34b45f8`; quiet-polling regressions passed through `5942a74`.
[Guarded correction deployment](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-dialog-deploy-5fcc458-20261205-v1.json) PASS at `5fcc458` with
HTTP reachable, protected services unchanged, exact live SHA, limit eight
and zero active publications. This historical deployment was not itself live public acceptance. Subsequent
two-site public HTTPS and panel-restart acceptance passed at `cbb16b7`, and
the owner confirmed correct use. Exact real independent-stop receipt is not
recorded separately. Do not claim public reachability from a URL alone.

- Up to eight independent Quick Tunnels, one per owned running static site.
  Reuse the existing isolated public origin and child-process lifecycle.
- Per-site status and exact-site stop/restart/removal guards; the Cloudflare
  workspace lists all current publications. The legacy summary reports an
  active or uncertain session if any exists.
- Poll the selected visible publication or Cloudflare overview once per second
  while starting/stopping, for at most 75 seconds; stop after a settled result,
  read failure or leaving the view. No automatic mutation, permanent polling
  or background restart.
- Compact Public access card with status, address, copy/open and Unpublish;
  retain explicit public intent and the distinction between URL assignment
  and verified reachability.
- Node hosting, named tunnels, accounts, DNS and persistent runit connectors
  are outside this MVP. Eight concurrent live tunnels are not yet qualified
  for A8 endurance or resource consumption.
- Scoped A8 QA: [format, both typechecks and backend PASS](https://github.com/MichalMatu/local-agent/commit/d2540fffb1903a13cab0c71065f711b24f9e2366) at
  `530fb22`; UI stopped on selector failures. [Corrected site-fleet UI PASS](https://github.com/MichalMatu/local-agent/commit/8bbd5b64c3ad04d6007c6a39f3d981d318514771)
  at `458c810`; the direct npm invocation failed before remaining tests.
  [Remaining UI](https://github.com/MichalMatu/local-agent/commit/9e726b15559b06bead3518d539176ad96f3228ec) recorded 46/48 PASS; [clipboard correction](https://github.com/MichalMatu/local-agent/commit/613a0b3204e9a53c9734da5f9629f8e92c7b1150)
  recorded 13/14 PASS, leaving a CSS input fixture error. [Final editor/format PASS](https://github.com/MichalMatu/local-agent/commit/c62481d2b3ca86ff109841e9bfd02d1b9c6f57bf)
  at `c6257d9`. Subsequent changes were test-only; this is scoped incremental
  evidence, not a new whole-product clean-head QA or standalone build.
- [Guarded DEV deployment and live readback](https://github.com/MichalMatu/local-agent/blob/agent-control/.agent/hosts/android-termux-a8/supervisor/fa8acc66-2f97-4600-845f-b35b0ada3a78/task-results/pockethost-a8-static-multitunnel-deploy-c6257d9-20261205-v1.json) PASS at
  `c6257d9`: UX-LOCK 40 paths, protected services unchanged, HTTP reachable,
  live API limit 8 and zero active publications. No real tunnel was started
  or stopped in that historical deployment. Subsequent two-site publication,
  restart acceptance and owner visual acceptance are recorded in the handoff;
  eight live tunnels/endurance remain unqualified.
  Owner update (5 December): publication state is not a panel restart gate.
  New publications at `cbb16b7` use a detached worker owning all eight possible
  origins and connectors. Focused A8 QA, guarded deployment and real two-site
  panel restart acceptance passed. Both URLs, worker/connector identities and
  HTTPS were preserved. Eight-tunnel endurance and device reboot remain
  unqualified. Do not require Unpublish or automatically recreate temporary
  addresses.

## CF1 implementation and acceptance

- CF1A public origin: scoped A8 QA PASS at `695a3ca`.
- CF1B Quick Tunnel session: scoped A8 QA PASS at `b08e168`.
- CF1C API and shared UI: scoped QA and build PASS at `122f31e72c6bf74743ffeb0ea490b5b2d0d2252b`.
  All 86 mapped UI tests across 12 files passed in three batches.
- Separate guarded A8 DEV deployment at the same SHA: PASS, HTTP 200,
  protected services and dependencies unchanged. See [quality gates](QUALITY_GATES.md).
- Owner manually published a static site and confirmed its public HTTPS URL works.
  A8 readback confirmed the same URL-assigned session before and after UX QA
  and deployment. No automated public publication or stop was performed.
- Final UX source `af0b35a6acb3fc03350d86d9263d7b655d6fa875`: clipboard fallback for private HTTP LAN,
  disclosure spacing, three new clipboard tests; 89/89 mapped UI tests,
  format, admin lint/types, code budgets and build PASS.
- Guarded UI-only HMR sync PASS at the final source; served component readback,
  panel PID/start ticks, publication URL and protected services unchanged.
  Startup marker remains `122f31e` by design.
- CF1 implementation is closed within this scoped acceptance. Independent
  external HTTPS probing, real connector shutdown and endurance remain
  unqualified. Do not interrupt the owner's active tunnel for these checks.

## CF1 contract

- Reuse the existing Static website card: Public access, Publish to Internet,
  temporary URL, copy/open, Unpublish, and a link to Services → Cloudflare.
- Extend the existing Cloudflare workspace with the same publication state;
  preserve its external connector diagnostics. Do not create another menu.
- Resolve a site by its existing owned identity, verified running process,
  assigned port and active release. Never accept an arbitrary URL, command,
  port or filesystem path from the browser.
- Use a narrowly scoped loopback public-origin adapter for the selected
  active site only; reject archived release previews, management APIs,
  non-GET/HEAD methods, ambiguous/encoded traversal and foreign targets.
  Keep the existing LAN gateway, admin listener and site release model intact.
- Use the installed cloudflared binary with fixed arguments, isolated
  configuration, explicit user intent and bounded startup. Do not use a
  shell or touch another connector, its config, credentials or DNS.
- The original CF1 admitted one explicitly owned temporary publication. The
  multi-site extension admits up to eight, with independent ownership and
  status. Distinguish starting, URL assigned, failed, stopped and unknown;
  URL assignment is not external verification. Stop only the exact owned
  connector; no background restart scheduler. CF2 supplies persistent runit
  lifecycle; a new Quick Tunnel may change URL.
- No tunnel starts on import, page load, reboot, panel restart or tests.
  Preserve existing protected services. Named/shared Pi Zero tunnel design
  remains separate: [shared tunnel proposal](CLOUDFLARE_SHARED_TUNNEL_MVP.md).
- Test local origin and lifecycle with isolated fixtures/fake connector:
  method/path denial, ownership drift, stale responses, malformed URLs,
  startup failure/timeout, stop and restart semantics. A8-only exact-SHA
  QA and separate guarded deployment. A real public HTTPS test requires
  a separately approved disposable fixture; never publish existing sites
  automatically.

[Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
are temporary development/demo endpoints, no account/domain required,
without uptime guarantee, limited to 200 in-flight requests and no SSE.
Named tunnels are the production path.

## Owner pause — external configuration

Owner direction (2026-12-05): preserve both existing external Cloudflare tunnels (Raspberry Pi Zero and Samsung S20) and all domain/DNS settings. The owner identifies wreckscanner.pl and dlugostoi.pl as available for future reuse; this is not a DNS inventory or cutover authorization. PocketHost remains a general-purpose hosting panel; an optional future purchased-subdomain provider is a separate side idea, not a platform redesign. Defer real Cloudflare operations and CF2/CF4/CF5 until the owner returns to configure them. Proceed autonomously with bounded local work through Chat Bridge: S8, S9, S10, then fixture-only S11 and review of existing persistent-data backup contracts. Preserve all independent external services, no package installation, real webhook/notification delivery, real-data mutation, reboot or off-device transfer. One coherent batch at a time; FAST FLOW and UX-LOCK remain mandatory.

## Later stages

CF2 must preserve the already-qualified panel-independent temporary worker.
Any persistent runit enrollment or crash recovery must reuse the existing
provenance and desired-state contract; no competing scheduler. CF3 keeps credentials server-side and scope-limited.
CF4 validates hostname collisions, mapping and rollback before changes.
CF5 proves actual HTTPS availability, reconnect, shutdown and recovery.
Use one shared publication model across the Static, Node and Cloudflare
views rather than independent implementations.
