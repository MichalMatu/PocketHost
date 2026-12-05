---
status: active
owner: core
last_reviewed: 2026-12-05
purpose: Incremental public publishing for owned hosting projects
---

# Cloudflare publishing

The initial single-site CF1 was accepted within its recorded scope. The owner
has approved a static-only CF1 extension with independent publications and
compact status polling. CF2–CF5 and S8–S12 remain deferred. No real application
publication, package change or existing tunnel shutdown is implied by coding
or QA.

| Stage | Scope                                                              | Estimated difficulty | State                                             |
| ----- | ------------------------------------------------------------------ | -------------------- | ------------------------------------------------- |
| CF1   | Quick Tunnel without account, one static site, temporary HTTPS URL | Low                  | Closed — scoped implementation and DEV acceptance |
| CF2   | Owned runit enrollment, lifecycle and reconnect/readback           | Low–medium           | Deferred                                          |
| CF3   | Cloudflare account setup and scoped API integration                | Medium               | Deferred                                          |
| CF4   | Named tunnel, domains/subdomains, routing and Node hosting         | Medium               | Deferred                                          |
| CF5   | Diagnostics, recovery and endurance qualification                  | Medium               | Deferred                                          |

## CF1 multi-site MVP — active

- Up to eight independent Quick Tunnels, one per owned running static site.
  Reuse the existing isolated public origin and child-process lifecycle.
- Per-site status and exact-site stop/restart/removal guards; the Cloudflare
  workspace lists all current publications. The legacy summary reports an
  active or uncertain session if any exists.
- Poll the selected visible publication or Cloudflare overview once per second
  while starting/stopping, for at most 30 seconds; stop after a settled result,
  read failure or leaving the view. No automatic mutation, permanent polling
  or background restart.
- Compact Public access card with status, address, copy/open and Unpublish;
  retain explicit public intent and the distinction between URL assignment
  and verified reachability.
- Node hosting, named tunnels, accounts, DNS and persistent runit connectors
  are outside this MVP. Eight concurrent live tunnels are not yet qualified
  for A8 endurance or resource consumption.
- Source implementation is in progress; exact-source QA and guarded DEV
  deployment are pending. The owner must explicitly unpublish existing
  temporary sessions before a panel restart. Real two-site publication and
  independent unpublish are owner acceptance steps.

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

## Later stages

CF2 reuses the existing runit provenance and desired-state contract; no
competing scheduler. CF3 keeps credentials server-side and scope-limited.
CF4 validates hostname collisions, mapping and rollback before changes.
CF5 proves actual HTTPS availability, reconnect, shutdown and recovery.
Use one shared publication model across the Static, Node and Cloudflare
views rather than independent implementations.
