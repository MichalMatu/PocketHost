---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Owned public publishing topology, current migration cleanup and historical evidence
---

# Cloudflare publishing

## Current topology and owner cutline

Owner 23 December: finish two production services and organize Cloudflare, retain every domain for future owned projects. No new code/feature scope. [Sole work order](NEXT_STEPS.md#resume-here), [verified state](HANDOFF_NEXT_CHAT.md).

```text
Public app hostname -> Cloudflare DNS -> shared managed A8 app tunnel
    -> owned hostname dispatcher (Unix origin) -> verified app runtime
Remote panel -> separate owner-protected tunnel + Cloudflare Access
    -> same native PocketHost panel with PocketHost authentication
LAN -> same PocketHost panel with its own access policy
```

Actual account inventory verified 24 December 01:05 CET: four accessible zones (`ilestoi.pl`, `photomap.pl`, `dlugostoi.pl`, `wreckscanner.pl`), exactly two tunnels. The shared managed A8 app connector is healthy with `ilestoi.pl` and `photomap.pl`, independently verified HTTPS and media. `panel.dlugostoi.pl` remains separate with anonymous Cloudflare Access redirect (302). The two primaries occupy 2/24 local publication slots; all four zones have verified unused first-level hostname availability, and apex `dlugostoi.pl`/`wreckscanner.pl` have no conflicting routing record. No synthetic DNS record created.

## Publication contract

- One owned named connector/dispatcher for multiple Static, Node and Python projects and account zones; the local Named publication limit is 24, not a domain-count or Cloudflare-account limit.
- Owner selects an accessible zone and apex or available first-level subdomain per publication. Verify DNS write scope, existing exact A/AAAA/CNAME/NS and local duplicate hostname; ordinary publish refuses conflicts. Only explicitly reviewed existing CNAME migration is eligible for the exact transfer operation.
- Keep immutable project/hostname/account/zone/tunnel/record identity, serial writes, durable intent and readback. A failure or lost receipt is unknown until reconciled, not permission to repeat. Unpublish only owned DNS/ingress; never adopt foreign routes, delete zones, or blanket-delete records.
- Separate project readiness, connector health and external HTTPS; no arbitrary origin/port or direct admin/SSH/MQTT publication. Explicit 404 catch-all for owned routes. Quick Tunnel temporary publication remains independent; no automatic URL recreation.
- Preserve owner-only Cloudflare Access and PocketHost auth for panel; never treat an app tunnel as a management bypass. [Panel auth contract](PANEL_AUTH_MVP.md).

## Current cleanup

**CLOSED:** exact apex transfers preserved record identities; both primaries independently verified. Seven obsolete exact routing CNAMEs removed, complete DNS inventory 18→11 with all nonselected unchanged. Old S22/Pi connectors stopped persistently, old test connector already down; all three old tunnel identities verified zero active connection clients, DNS and private routes before deletion. Final independent provider list has exactly two tunnels. Keep all four zones, MX/TXT/CAA, unrelated DNS and protected panel. Original app data retained; no stale-writer routing rollback.

## Historical evidence and deferred scope

CF-P01/02 were accepted scoped (temporary and named hosting for Static/Node/Python); CF-P03 closed scoped; CF-P04/05 operational two-app migration accepted in recorded scope. Broader onboarding, Premium/managed subdomain service, account/provider policy, commercial entitlement, full endurance and physical reboot remain deferred. Previous complete version (immutable) (pre-v1 record retired) retains full historical plan and evidence. The [old Pi shared-tunnel proposal](CLOUDFLARE_SHARED_TUNNEL_MVP.md) is superseded.

## 11 December — owner-requested publication expansion (next after Recovery R01–R05)

### 12 December — source audit and unified product direction

### Implementation order — FAST FLOW

## Remote Panel Access and Premium — future owner-approved scope

## CF3 — accepted scoped, UX follow-ups deployed

### CF3 follow-ups — deployed scoped

## CF1 multi-site MVP — accepted within recorded scope

## CF1 implementation and acceptance

## CF1 contract

## Owner pause — external configuration

## Later stages
