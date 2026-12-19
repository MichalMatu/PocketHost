---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Last verified state, scoped evidence and acceptance limits
---

# PocketHost handoff

## Last confirmed state

**19 December 2026 · private A8 DEV Standalone · scoped verification.**
[Workflow](AUTONOMOUS_WORK.md) · [Queue](NEXT_STEPS.md#resume-here) ·
[Blockers](VALIDATION_FOLLOWUPS.md#blocked-work).

The last confirmed served revision at 14:41:24 UTC on 19 December is `90952a9dd50627044c624433a9bd3297e36e075b`,
following `f8eb03586cf22b5b700a41ef08d0a60d16de79be`.
This is private device source. Public main is a separate reference.
The read-only witness matched the clean checkout, runit and gateway source markers,
PID/start ticks and a served feature on HTTP 200. This was not a deployment.
Check for newer [paired results](tooling/LOCAL_AGENT_FLOW.md) before acting.

## Current A8 state

[Private checkpoint](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-19-static-github-update.md)
records staging, guarded activation and independent served verification.
The terminal result confirmed pinned Static GitHub v1 → v2 → v1 on one
disposable site, unchanged process, stale request refusal and unchanged
active catalog. No real site, public route or DNS was changed.

An owner-reported LAN outage was resolved at 14:51:31 UTC. The owned panel
was running; the Wi-Fi gateway was disabled. Restored the existing private
Wi-Fi binding; the LAN panel returned HTTP 200 without a restart or change to
Standalone source. [Private evidence](https://github.com/MichalMatu/pockethost-a8-agent/blob/fc817e2bcdfc6156c42eb4924ebcaaffb005cecd/docs/checkpoints/2026-12-19-mvp-sequential-acceptance.md#owner-reported-lan-outage). No public access changes.

At 15:08:25 UTC fresh anonymous LAN requests to protected management APIs
returned 401 after the owner changed the login mode. [Private evidence](https://github.com/MichalMatu/pockethost-a8-agent/blob/38807677ca018773e6b111e509e6d493dd2765f4/docs/checkpoints/2026-12-19-mvp-sequential-acceptance.md#local-sign-in-gate-after-owner-change).
No account changes by the agent, and no separate test of a real authenticated session.

## Evidence and limits

- [A8 MVP checks](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-19-mvp-sequential-acceptance.md)
  covered Python/SQLite data continuity, Node and Static version changes
  and detached recovery on disposable projects. These are scoped API and
  HTTP observations. A complete owner browser journey remains open.
- [Incomplete backup handling](https://github.com/MichalMatu/pockethost-a8-agent/blob/45855eb2fa8a8c119b9f894e7da31e5359ec02fe/docs/checkpoints/2026-12-19-incomplete-backup-admission.md)
  was verified with an isolated failure fixture. Preserve existing backups.
- [Scoped A8 monitoring verification](https://github.com/MichalMatu/pockethost-a8-agent/blob/450f478402faf84c62b8f1743badfc7b4d5bade1/docs/checkpoints/2026-12-19-mvp-sequential-acceptance.md#dot-continuation-live-ownership-and-monitoring) at 14:42:45 UTC confirmed the served route and read-only API. A disposable process appeared with unverified ownership and disappeared after exit. No browser or Files acceptance; the known Files fixture was inactive and no headless browser was found on the A8 PATH.
- [Remote status scope](PANEL_AUTH_MVP.md#remote-access-assessment)
  separates local preview evidence from the still gated Internet pilot.

## Verified UX and scope

The [18 December record](https://github.com/MichalMatu/PocketHost/blob/d1d10112b75e3062f182e19db9b80116b1968c9c/docs/HANDOFF_NEXT_CHAT.md)
covers earlier mobile checks, private Static, Node and Python demo
lifecycles and source recovery on the device. Reuse those results only
within their original boundaries. Local recovery is not off-device backup.

[Panel login](PANEL_AUTH_MVP.md) was previously exercised in both modes.
Recheck actual mode without credentials. [Website HTTPS](CLOUDFLARE_ROADMAP.md)
does not establish remote administration. The [owner journey](FRESH_INSTALL_ACCEPTANCE.md),
physical qualification and FR-05 remain distinct.

## PH-03 browser MVP

Isolated A8 checks covered the two entry policies, a synthetic owner login and a disposable Static action over loopback. The English remote access card shares website domain fields and requires a subdomain. Neither adapter nor card is active in the served panel. The subsequent combined registered QA command stopped at the A8 memory limit; the exact candidate was staged, not deployed. The focused React interaction test for the English card passed under the existing memory budget. A separate loopback test passed with signed synthetic Access assertions and a distinct PocketHost session. The shared login HTTP response and focused React interaction passed on A8, with local-only password recovery; UX-LOCK passed 329 paths. The default-off handler for the built login shell passed an isolated build-shaped fixture and a separate root typecheck. The real disposable Static project passed start, HTTP readback and stop behind both gates. The isolated redirect leaves LAN routing unchanged. The English address preview in local Security passed a focused UI test and UX-LOCK; it cannot publish. The scoped Static catalog, Start readback and logout passed the named React test. Root TypeScript passed; admin TypeScript reached its heap limit without code diagnostics. The independently compiled Vite assets passed the offline HTTP journey, including Secure cookie handling, logout and denied session reuse. The admin-only check then reached the Agent inactivity limit, below the memory ceiling. Both admin TypeScript projects passed separately on the exact candidate within the existing A8 memory budget. The browser and disposable A8 build are ready. Isolated Chrome signed in and started the disposable site. The remote Stop dialog was not rendered, and the fixture was shut down. The corrected confirmation passed the scoped A8 regression and UX-LOCK. Real Chrome on the isolated build passed login, Start, Cancel with running readback, Stop, logout and denied session reuse. A8 cleaned up; no production DNS/Cloudflare work. The exact copied public URL has not been tested. No headless browser was found on the A8 PATH. This is not a full browser or deployment result. The running panel remains unchanged. No result here qualifies the built browser journey or actual Internet access. DNS, tunnels and the existing panel were not changed.

## Next bounded work

Only [Resume here](NEXT_STEPS.md#resume-here) selects the next action.
