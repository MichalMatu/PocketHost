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
| PH-WAN / owner and network | The private-device wizard is paused. The browser-first login policy and management path are not yet qualified. Hosted-site HTTPS and the local status preview do not qualify a remote panel. | Verify the separate default-off admin ingress and both login modes offline. Then select and explicitly authorize the exact dedicated hostname and Access configuration. Preserve existing publication routes and DNS until that scope is confirmed. |
| PH-03 browser / owner and DEV | Owner approved one isolated Mac Chrome exercise. The first run stopped before login at the synthetic redirect; the A8 fixture closed. | The targeted rerun verifies sign-in, disposable Start/Stop, logout and denied session reuse in Chrome, with matching A8 cleanup. No production DNS/tunnel work. |
| FR-04D / owner | [Owner journey](FRESH_INSTALL_ACCEPTANCE.md) includes actual login and recovery. Synthetic app tests cover only their own lifecycle. | Owner performs the remaining account-specific actions and supplies the observation. Continue authorized private checks independently. |
| PH-04 browser / DEV | The A8 monitoring route/API were verified, but no browser view was captured. The known disposable Files fixture was inactive, and no headless browser was found on the A8 PATH. | A verified disposable Files/recovery fixture and an observer allowed by the [Test Lab contract](TEST_LAB.md) can read the exact served revision. Do not use live owner data. |
| FR-04D3 / device | [Physical clean installation](FRESH_INSTALL_ACCEPTANCE.md) deferred. The earlier reset authority was consumed. | A separate authorized clean-device window and exact target are available. Never reset this A8 to clear a blocker. |

## Deferred scope

[Release qualification](FINAL_RELEASE_ACCEPTANCE.md), migration, reboot,
external backup and production DNS remain separate. Use the
[roadmap](ROADMAP.md) for product direction.
