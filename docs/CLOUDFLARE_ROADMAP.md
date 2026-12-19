---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Incremental public publishing for owned hosting projects
---

# Cloudflare publishing

The initial single-site CF1 was accepted within its recorded scope. The owner
has approved a static-only CF1 extension with independent publications and
compact status polling. CF3 is deployed with scoped mock QA and local readback;
owner real-account read and save/reload acceptance passed. CF2 and CF4–CF5 development is now approved in the scoped order below; historical states describe prior acceptance, not a current development stop. No real application publication, package change or existing tunnel shutdown is implied by coding or QA.

| Stage | Scope                                                              | Estimated difficulty | State                                             |
| ----- | ------------------------------------------------------------------ | -------------------- | ------------------------------------------------- |
| CF1   | Quick Tunnel without account, one static site, temporary HTTPS URL | Low                  | Closed — scoped implementation and DEV acceptance |
| CF2   | Owned runit enrollment, lifecycle and reconnect/readback           | Low–medium           | Named MVP accepted; recovery separately gated     |
| CF3   | Cloudflare account setup and scoped API integration                | Medium               | Accepted — scoped; UX follow-ups deployed         |
| CF4   | Named tunnel, domains/subdomains, routing and Node hosting         | Medium               | Named MVP accepted; recovery separately gated     |
| CF5   | Diagnostics, recovery and endurance qualification                  | Medium               | Deferred                                          |

## 11 December — owner-requested publication expansion (next after Recovery R01–R05)

The owner requests temporary and permanent public publishing for **Static,
Node.js and Python**, using the same existing UX and existing Cloudflare
account. This authorizes source analysis, implementation and fixture QA after
the current Hosting Recovery & Autostart scope and its completed handoff, not real DNS changes, public
publication, connector replacement or migration of existing domains. Earlier
deferral is superseded for this development scope only.

### 12 December — source audit and unified product direction

Audited exact source `bbe9e66ddc202411ea6201cd8146225ece00cc39`. Recovery R01–R05 is deployed scoped; owner now requests Cloudflare development. Reuse rather than replace:

- `cloudflare-account.ts`: persisted local account token, explicit GET inventory of accounts/zones/tunnels, selected account; no named tunnel/route/DNS writes.
- `quick-tunnel-session.mjs`, `quick-tunnel-control.mjs`, `quick-tunnel-worker.mjs`, and declarations: Static/Node identity-specific bounded sessions and independent workers; keep existing IPC paths and status compatibility. Python kind is absent. Static live public acceptance is scoped; Node code is gated by existing runtime/public DEV flags.
- `public-static-origin.mjs`: verified Static GET/HEAD origin. `public-node-origin.mjs`: shared Node/Python dynamic HTTP transport, exact Node loopback wrapper. Python already uses `createPythonApplicationOrigin` through `python-lan-origin.ts`; `PythonProjectRuntime.applicationTarget(id)` attests selected release/readiness and stable digest/port. Extend this existing transport with a Python loopback publication adapter, not another proxy.
- Transport currently rewrites Host to loopback, strips forwarded/hop headers, destroys WebSocket upgrades and uses bounded timeouts. Qualify redirects, cookies, uploads, application-generated public URLs, streaming and forwarded HTTPS/host behavior against actual applications before public cutover. Add WebSockets only if required; do not claim support now.
- `site-fleet-api.ts`, `node-project-api.ts`, `python-project-http.ts`: first two have Quick publication routes; Python has none. Reuse `static-public-access-panel.tsx` and `use-static-publications.ts` (currently Static/Node, Quick-only schema). Services → Cloudflare remains canonical. Preserve UX-LOCK; no shared-component or theme rewrite.
- `cloudflare-tunnel-diagnostics.ts` is read-only and explicitly treats existing external runit connector as not owned. Never adopt it. The historical Pi shared-tunnel proposal is superseded for the new A8 design.

### Implementation order — FAST FLOW

CF-P01 (CF4B/C0–C1) is **CLOSED_SCOPED / ACCEPTED** on exact A8 LIVE `9acf85989aee83d44d2b566b0d5444c35dfb3918`. See [qualification](QUALITY_GATES.md#12-december--cf-p01-temporary-https-parity) and [owner acceptance](https://github.com/MichalMatu/PocketHost/blob/013591ef806a5c1f3b4bb6e301bd53a411c62424/docs/HANDOFF_NEXT_CHAT.md#cf-p01--temporary-https-handoff). Real HTTPS accepted for all three runtimes: Static automated, Node/Python owner-reported; final read-only inventory PASS; one active publication per runtime intentionally retained by owner instruction. CF-P02 source development, fixture QA and guarded DEV rollout have since been separately authorized; real public/DNS operations still require distinct owner approval.

CF-P02 is **CLOSED_SCOPED / ACCEPTED** on A8 LIVE `5c2c0d47bbdda9f4518bd0d0cc24ae4ad75fdfca`. Real three-runtime HTTPS and independence accepted by owner; final shared UX accepted. Focused QA, guarded deployment, Node HTTPS before/after, exact DNS/routing continuity, protected services and Static Test Lab PASS. Owner intentionally retained only Node Named plus all three Quick publications; do not reactivate the other two. [Acceptance record](https://github.com/MichalMatu/PocketHost/blob/013591ef806a5c1f3b4bb6e301bd53a411c62424/docs/HANDOFF_NEXT_CHAT.md#cf-p02--named-publication-closed-scoped) and [receipts](QUALITY_GATES.md#12-december--cf-p02-named-publication-preflight). Ongoing HTTPS status re-verification and expanded final Lab recapture deferred; no full regression or endurance claim. CF-P03 subsequently CLOSED_SCOPED; CF-P04/CF-P05 explicitly deferred as a separate operational assignment, not a prerequisite for further product development. No migration, Premium or further public changes authorized by this closeout.

**Owner refinement (12 December): approved FAST FLOW, 80/20, working end-to-end MVP first.** Keep a small common publication contract (runtime kind/ID, mode, desired state, assigned address and observed readiness) and reuse existing adapters, workers, UI and supervisor. No new manager process, generic migration framework, provider SDK, billing, extra infrastructure or speculative abstractions. Each packet must deliver an observable working capability, not just another layer or mock. Group coherent changes; one focused exact-SHA QA and guarded rollout per packet, do not repeat passed checks. Fix actual blockers to the end-to-end flow first. Defer nonblocking polish, rare edge cases and broad regression to a separately scoped release checkpoint. Preserve mandatory ownership, UX-LOCK, rollback and protected-service gates; do not waive failed relevant checks. Report incomplete work as such. Once a packet is deployed, qualify the real configured behavior with the smallest safe fixture; actual public/DNS operations retain separate explicit approval.

1. **CF4B temporary publishing parity.** Extend the existing kind-aware publication/session contract and owned-origin resolver to Python; keep Static/Node compatibility and current URLs. Wire Python API and extend the existing common feature-local Public access panel/hook to all three runtimes; no Python-specific duplicate panel. Share publication state, actions, loading, errors, polling and address copy/open; use thin runtime adapters only where APIs or capabilities differ. Preserve exact project identity/owner admission, lifecycle and archive behavior; qualify focused fixtures and guarded A8 rollout. Confirm configured Node availability, not merely mocked enablement.
2. **CF2A/CF4A account and named connector.** Reuse the saved account and bounded client. Add scoped API operations for a new remotely managed PocketHost-owned named tunnel, configuration and proxied DNS CNAME. Read collisions, prove ownership, serialize edits to the tunnel configuration, record exact DNS IDs and rollback only owned changes. One independent named connector on A8 can serve multiple hostnames across selected account zones. Existing Quick Tunnel workers remain independent.
3. **CF2B/CF4C–D durable publication.** Persist project kind/ID, mode, hostname, tunnel/zone/DNS record IDs and desired state; retain one existing runit supervisor. Stable loopback origin bindings or a single owned hostname dispatcher must resolve only the selected attested projects; deny unmatched hosts. Never target panel, SSH, MQTT, arbitrary ports or release previews. Restore owned named connector/origins on restart without changing hostname or starting explicitly stopped projects. Distinguish application, connector and external HTTPS readiness; no new scheduler. Keep public hostname fixed even when the app is unavailable.
4. **CF4E UX and CF5 verification.** Extend the same canonical Public access module for Temporary URL / Own domain, zone selection, hostname preview, Publish/Unpublish and honest status; no separate per-runtime or per-mode UI implementation. Follow the [root 80/20 and UX rules](../AGENTS.md). One Services → Cloudflare overview. Run focused A8 QA and guarded rollout; use a disposable hostname and fixture only after owner approves exact real public operation. Verify three runtimes, HTTPS, isolation, reconnect, failure/rollback, app stop and stable hostname. No unrequested public writes.
5. **CF-P04/CF-P05 — deferred separate operational assignment: IleStoi.pl (S22), PhotoMap.pl (Pi Zero) → A8 and production acceptance.** Owner will schedule this when available; it does not block further product development. When separately authorized, migrate one service at a time as an operator task using the existing Local Agents and existing backup/restore or simple application-native tools. Do not write a generic migration feature, UI, transfer service or new database tooling. Existing A8 copies contain test data; verify actual source and data before any transfer. For each service use an application-consistent backup, isolated restore, essential integrity/workflow checks and test hostname; approve real data transfer and exact DNS cutover separately. Avoid concurrent production writers, preserve old source/backup for rollback, and reconcile any new writes before reversal. Do not retire the old service until owner acceptance. If a necessary app-specific operation is missing, choose the simplest documented operator procedure, not a new product subsystem.
6. **Premium publication, later product layer (not current MVP).** Free PocketHost local hosting and optional own-account publishing; proposed premium managed subdomain on an owner-approved zone. Assume customer apps run on their own devices, not arbitrary customer code on A8; centralized hosting would need a separate isolation/capacity decision. Later small provider-side service handles entitlement, unique hostname reservation, per-device tunnel/route lifecycle, scoped credentials, billing status, abuse response and revocation. Never ship provider Cloudflare account token to customer installations; only device-specific connector credentials. Same publication model/UX, not another hosting engine. Do not implement billing or a provider platform in this sprint. Managed subdomain support is only a future extension of the shared publication contract.

Historical CF3 owner account evidence: four zones, two named tunnels, read/save accepted. `wreckscanner.pl` and `dlugostoi.pl` were identified as possible future reuse; current ownership/DNS/availability and final premium domain choice are unverified. A first-level test subdomain on a specifically approved zone is preferable to a production apex. No real API mutation, domain migration, data transfer, physical reboot or new billing consent is implied.

Official reference: [remote tunnel API](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel-api/), [Quick Tunnel limits](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), [Tunnels for Platforms](https://developers.cloudflare.com/tunnel/features/tunnels-for-platforms/). Own-zone subdomains use ordinary tunnel routes/DNS; customer-owned vanity domains may later need Cloudflare for SaaS. Recheck account limits, service terms and pricing before commercial release.

## Remote Panel Access and Premium — future owner-approved scope

Owner selected this direction on 12 December. Keep the active Local Agent Integration MVP unchanged; no implementation, DNS changes, remote admin exposure or new Agent tasks in this planning update.

- **Remote Panel Access MVP (next separate development packet):** free own-account/own-domain mode using existing Cloudflare account, Named Tunnel, DNS and runit integration, plus a dedicated authenticated management ingress. Use Cloudflare Access rather than a new PocketHost account system. Reuse existing Network Access UI and shared components where compatible with UX-LOCK; preserve independent LAN access. Do not route the admin through ordinary application Publish or an unprotected Quick Tunnel. The current unauthenticated LAN/admin policy remains unchanged until explicit scope approval.
- **Mandatory remote-access admission:** require a verified owner-only Access policy before exposing any hostname; validate the Access JWT (issuer, audience, signature and expiry) at the connector or dedicated origin boundary, fail closed, and prevent unauthenticated bypass through alternate routes. Check actual remote login and denied unauthenticated/unauthorized HTTP, API, terminal and WebSocket requests; preserve origin/CSRF protections and independently usable local access. Revocation/disable must stop remote access without changing hosted-app routes. No public admin exposure from configuration alone. Review session and long-lived WebSocket revocation behavior; qualify exact authorized scope before live DNS/Access writes.
- **Premium (later):** one optional managed subscription for remote panel addresses, managed application subdomains, automatic tunnel/HTTPS provisioning and managed access. Free own-account access remains available. Reuse the same tunnel/publication infrastructure where compatible, but keep authenticated management routing distinct from public app routes. Provider credentials stay provider-side; customer devices receive only narrowly scoped credentials. Review commercial terms, licensing/partner permission, costs, tenancy, entitlement, isolation and revocation before selecting the provider model or implementing billing. Example addresses are illustrative, not reserved domains.
- **Sequencing:** finish LA-01–LA-04 first; then separately approve Remote Panel Access MVP; Premium is a future commercial packet. CF-P04/05 remain independently deferred. No provider backend or generalized security redesign in the active Agent packet.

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
