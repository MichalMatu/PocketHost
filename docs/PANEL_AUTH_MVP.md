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
- The owner paused the private-device wizard. Start with one browser login
  and the existing owner account. On the trusted LAN, the local requirement may
  be optional. On the separate remote entry, a verified PocketHost session
  is always required for protected requests, regardless of the LAN switch.
- The exact A8 source audit confirmed that the current development binding is
  shared across existing admin gateways and terminal admission. Reuse the
  login view, not that admission decision. The remote HTTPS cookie is Secure
  and restricted to the admin host; website publication stays independent.
- English UI: reuse the existing **Public access** domain/subdomain interaction,
  preview, status and canonical actions. Require a dedicated subdomain for the
  panel; reject occupied addresses and never overwrite a website. Label the
  local switch **Require sign-in on the local network** and the remote rule
  **Sign-in always required for remote access**. Do not promise one prompt.
  Report external availability only after an off-LAN check. Disabling the
  remote path must not stop the LAN panel or published sites.
- Qualify with synthetic data first, default off and loopback only. Protect all
  management API reads/writes; keep terminal, account recovery and access-mode
  changes local until separately qualified. The existing read-only status proof
  is not a full-panel browser test. The Internet-facing path stays behind a
  dedicated Cloudflare Access entry and the [PH-WAN gate](VALIDATION_FOLLOWUPS.md#blocked-work).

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
