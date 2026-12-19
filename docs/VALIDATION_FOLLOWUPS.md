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
| PH-WAN / DEV and network | Owner authorized a dedicated Internet pilot. The live private deployment and isolated remote origin are distinct; verified hostname, owner-only Cloudflare Access identity, account permissions and owned rollback are still prerequisites. | Verify an unused hostname and exact Access policy on the selected account. Then use only the separately authenticated loopback origin, preserve existing site routes, and check a fresh browser from outside the LAN. If any prerequisite is unavailable, keep the production route closed. |
| FR-04D / owner | [Owner journey](FRESH_INSTALL_ACCEPTANCE.md) includes actual login and recovery. Synthetic app tests cover only their own lifecycle. | Owner performs the remaining account-specific actions and supplies the observation. Continue authorized private checks independently. |
| PH-04 browser / DEV | The A8 monitoring route/API were verified, but no browser view was captured. The known disposable Files fixture was inactive, and no headless browser was found on the A8 PATH. | A verified disposable Files/recovery fixture and an observer allowed by the [Test Lab contract](TEST_LAB.md) can read the exact served revision. Do not use live owner data. |
| FR-04D3 / device | [Physical clean installation](FRESH_INSTALL_ACCEPTANCE.md) deferred. The earlier reset authority was consumed. | A separate authorized clean-device window and exact target are available. Never reset this A8 to clear a blocker. |

## Deferred scope

[Release qualification](FINAL_RELEASE_ACCEPTANCE.md), migration, reboot,
external backup and production DNS remain separate. Use the
[roadmap](ROADMAP.md) for product direction.
