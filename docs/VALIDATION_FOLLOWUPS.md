---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Blockers and conditions for reopening work
---

# PocketHost validation follow-ups

## Blocked work

Keep one row per dependency. Attach a sanitized evidence reference and
move work back to [Resume here](NEXT_STEPS.md#resume-here) only when
the trigger changes. A blocked rollout leaves local investigation open.

| ID / owner | Blocker | Reopen when |
| --- | --- | --- |
| PH-WAN / owner and network | [Panel access](PANEL_AUTH_MVP.md) covers a private LAN. Owner chose private administration first, public Cloudflare Access follow-on second. A selected macOS host can reach the owned LAN origin and has the connector executable. Always-on operation, Cloudflare One access and the outside-LAN client are not yet verified. | Confirm those three prerequisites and restrict access to the single private panel address and port. Acceptance for the private path includes authenticated use, non-owner denial, recovery and existing-route continuity. Only then carry the public path into active scope. |
| FR-04D / owner | [Owner journey](FRESH_INSTALL_ACCEPTANCE.md) includes actual login and recovery. Synthetic app tests cover only their own lifecycle. | Owner performs the remaining account-specific actions and supplies the observation. Continue authorized private checks independently. |
| PH-04 browser / DEV | The A8 monitoring route/API were verified, but no browser view was captured. The known disposable Files fixture was inactive, and no headless browser was found on the A8 PATH. | A verified disposable Files/recovery fixture and an observer allowed by the [Test Lab contract](TEST_LAB.md) can read the exact served revision. Do not use live owner data. |
| FR-04D3 / device | [Physical clean installation](FRESH_INSTALL_ACCEPTANCE.md) deferred. The earlier reset authority was consumed. | A separate authorized clean-device window and exact target are available. Never reset this A8 to clear a blocker. |

## Deferred scope

[Release qualification](FINAL_RELEASE_ACCEPTANCE.md), migration, reboot,
external backup and production DNS remain separate. Use the
[roadmap](ROADMAP.md) for product direction.
