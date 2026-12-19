---
status: implemented-scoped
owner: core
last_reviewed: 2026-12-19
purpose: Current single-owner panel authentication and private development mode
---

# FR-04D2 — PANEL-AUTH-MVP

**DEPLOYED_SCOPED.** Owner confirmed panel recovery and selected login OFF; actual API admission verified in both modes. This records the earlier selection. Check the actual mode before use. [Remote owner access assessment](NEXT_STEPS.md#resume-here) remains separate from [live access changes](VALIDATION_FOLLOWUPS.md#blocked-work). [Original implementation contract, superseded decisions and history](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/PANEL_AUTH_MVP.md).

## Work mode and boundaries

One administrator account and one Security workspace. Existing credentials and password retained. No multi-user RBAC, public panel, parallel auth system, new dependencies or UI library. Agent transport stays independent. HTTP on private LAN unencrypted, hosted Node same-UID trusted (not sandboxed). Agent never handles real passwords, sessions/proofs or mutates account; owner selects mode.

## E2E implementation contract

- Setup: direct owner browser registration only on pristine unconfigured management origin, exclusive single winner, origin/intent guard; configured/invalid account cannot reopen registration. Account state private, salted password KDF, throttling, session expiry/revocation, cookie scope and no hosted-origin forwarding. Recovery host-authorized, generation-bound, single-use, browser-held proof; no unrestricted reset.
- Protected mode: actual authenticated session for management reads/writes; anonymous bootstrap assets/status only. Owner authority replaces extra hosting token; host-local operations remain host-local. Origin/intent and owned gateway checks, raw/public origin denial; never confuse LAN proxy with host-local privilege.
- Development mode: Security → Administrator account → Disable login / Enable login. OFF has no session timeout and permits management from trusted private gateway; preserve account/password. Only authenticated owner can disable via HTTP; re-enable restores sign-in immediately. Generation changes revoke sessions/terminal streams. No WAN. If sign-in refused, owner may use actual interactive native Termux from deployed checkout: `node src/modules/host/panel-auth-local.ts login-off` (reverse `login-on`); no SSH/browser terminal/Agent credential mutation. No rollback to pre-option account reader while OFF.
- UI: existing native feature-local CMS components, one canonical Security page, stable geometry and shared loading/error behavior. Immutable UX-LOCK; scoped exact exceptions only.
- Qualify with synthetic fixtures on registered A8 QA, no real credential export. Prior scoped auth, runtime lifecycle and mode tests PASS; actual ON anonymous denial and OFF seven management GETs per origin PASS. Still unverified: actual authenticated production session, real password recovery, full browser journey and responsive visual acceptance. No repeat passed tests.

## Remote access assessment

The [A8 readiness observation](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-19-mvp-sequential-acceptance.md)
covered trusted local control. Never route external traffic directly to
that endpoint or to the development panel. Keep website publication separate.

- For full administration, the recorded option is private access from
  owner-authenticated devices. No remote entry was enabled by that check.
- For a browser-only pilot, retain the separate read-only status preview.
  [Local DEV evidence](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-18-remote-status-preview.md)
  covers logout and stale forms on the prototype. The [pilot plan and local adapter test](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-18-remote-status-cloudflare-pilot-plan.md)
  cover synthetic requests on loopback. Neither proves installation in the
  served panel or a working external session.
- Owner rollout order: **private full administration first**, then a separate
  browser-accessible public hostname protected by Cloudflare Access only after
  outside-LAN acceptance of the private path. Keep one PocketHost account and
  the existing sign-in; do not add a second login option to the UI.
- Private candidate: one dedicated path from enrolled owner devices to the
  single private panel address and port, not the full LAN. Confirm a supported,
  always-on connector on the same LAN, and a client test device. Existing
  website-publication connectors are not a substitute. See [Cloudflare's
  private-network prerequisites](https://developers.cloudflare.com/cloudflare-one/setup/replace-vpn/device-to-network/).
- Public follow-on: not yet selected for implementation. Keep the admission
  path separate from hosted sites and the raw DEV/LAN endpoint. The status-only
  prototype does not qualify full administration. Do not route before the
  dedicated origin, explicit scope and admission tests are verified. See
  [PH-WAN](VALIDATION_FOLLOWUPS.md#blocked-work).

## Exit / handoff back

Close remaining owner journey under [FR-04](FRESH_INSTALL_ACCEPTANCE.md), recording real evidence and limitations; no FR-05 or public admin authorization.

## Verified starting point and defect

Historical source and original defect in [immutable contract](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/PANEL_AUTH_MVP.md).

## Historical console-free account flow — 14 December 2026 (first setup superseded below)

Historical; first setup superseded by direct registration. Recovery remains independently host-authorized.

## Owner decision: direct first-run setup — 14 December 2026

Direct first-run setup remains the contract above.

## Owner-requested optional login — 14 December 2026

Development-mode contract above supersedes timed-session workarounds.
