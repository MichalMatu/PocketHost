---
status: implemented-scoped
owner: core
last_reviewed: 2026-12-24
purpose: Current single-owner panel authentication and private development mode
---

# FR-04D2 — PANEL-AUTH-MVP

**DEPLOYED_SCOPED.** Owner confirmed panel recovery and selected login OFF; actual API admission verified in both modes. This records the earlier selection. Check the actual mode before use. [Remote owner access assessment](NEXT_STEPS.md#resume-here) remains separate from [live access changes](VALIDATION_FOLLOWUPS.md#blocked-work). Original implementation contract, superseded decisions and history (pre-v1 record retired).

## Work mode and boundaries

One administrator account and one Security workspace. Existing credentials and password retained. No multi-user RBAC, public panel, parallel auth system, new dependencies or UI library. Agent transport stays independent. HTTP on private LAN unencrypted, hosted Node same-UID trusted (not sandboxed). Agent never handles real passwords, sessions/proofs or mutates account; owner selects mode.

## E2E implementation contract

- Setup: direct owner browser registration only on pristine unconfigured management origin, exclusive single winner, origin/intent guard; configured/invalid account cannot reopen registration. Account state private, salted password KDF, throttling, session expiry/revocation, cookie scope and no hosted-origin forwarding. Recovery host-authorized, generation-bound, single-use, browser-held proof; no unrestricted reset.
- Protected mode: actual authenticated session for management reads/writes; anonymous bootstrap assets/status only. Owner authority replaces extra hosting token; host-local operations remain host-local. Origin/intent and owned gateway checks, raw/public origin denial; never confuse LAN proxy with host-local privilege.
- Development mode: Security → Administrator account → Disable login / Enable login. OFF has no session timeout and permits management from trusted private gateway; preserve account/password. Only authenticated owner can disable via HTTP; re-enable restores sign-in immediately. Generation changes revoke sessions/terminal streams. No WAN. If sign-in refused, owner may use actual interactive native Termux from deployed checkout: `node src/modules/host/panel-auth-local.ts login-off` (reverse `login-on`); no SSH/browser terminal/Agent credential mutation. No rollback to pre-option account reader while OFF.
- UI: existing native feature-local CMS components, one canonical Security page, stable geometry and shared loading/error behavior. Immutable UX-LOCK; scoped exact exceptions only.
- Qualify with synthetic fixtures on registered A8 QA, no real credential export. Prior scoped auth, runtime lifecycle and mode tests PASS; actual ON anonymous denial and OFF seven management GETs per origin PASS. Still unverified: actual authenticated production session, real password recovery, full browser journey and responsive visual acceptance. No repeat passed tests.

## Remote access: one native panel

The [A8 readiness observation](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-19-mvp-sequential-acceptance.md)
covered trusted local control. Never route external traffic directly to
that endpoint or to the development panel. Keep website publication separate.

- **Owner direction, confirmed 20 December: remove the restricted pilot.** The authenticated Internet and LAN panel use the same English app shell, menu, search, canonical routes, feature screens and normal owner workflows. Do not keep a reduced remote navigation projection, a separately maintained pilot router for those workflows, or blank views with no data. Do not duplicate UI or handlers. The four-destination current build is a deployed pilot baseline, not the target.
- **Unify normal owner behavior behind the existing security boundary.** After Cloudflare Access and PocketHost sign-in, reuse the canonical registered panel routes and the existing owned read/write handlers. Use shared authorization rather than an extra product restriction solely because the owner came from the Internet. Retain origin, intent, session, ownership, confirmations and negative checks. Unknown or unauthorized operations remain denied server-side. Do not forward the LAN listener or terminal, mount a catch-all management proxy, or rely on hidden buttons for authorization.
- **Host-only is narrow and per action.** Keep privileged host operations such as raw shell, account recovery, disabling login and device permissions local unless separately authorized. Do not use that boundary to block ordinary owner workflows or hide entire screens. Where a screen is safe, show its actual supported data and make any restricted action explicitly local on that same screen. An unimplemented normal operation is a gap, not an automatic LAN-only exception.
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

Historical source and original defect in immutable contract (pre-v1 record retired).

## Historical console-free account flow — 14 December 2026 (first setup superseded below)

Historical; first setup superseded by direct registration. Recovery remains independently host-authorized.

## Owner decision: direct first-run setup — 14 December 2026

Direct first-run setup remains the contract above.

## Owner-requested optional login — 14 December 2026

Development-mode contract above supersedes timed-session workarounds.
