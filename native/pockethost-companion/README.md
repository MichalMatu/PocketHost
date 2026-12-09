# PocketHost Companion

Optional Android/Shizuku bridge for Pro; current Basic does not require it. Browser cannot access Binder; Companion uses Android loopback and actual OS permissions. Git commit does not install APK.

## Deferred process recovery — ST-02R

Owner decision, 9 December 2026: move interrupted npm/build process recovery
from the Basic Termux panel to the optional Android Companion/Shizuku capability
backlog. This is a separate future scope, not an installed or validated feature.

- First qualify the actual Shizuku binder UID/permissions and visibility on A8.
  No root or complete process visibility assumptions. Refuse on unavailable,
  revoked or ambiguous privilege, identity or observation.
- Attest only PocketHost-owned operation records (operation ID, original PID,
  start ticks, UID, session/group and exact scratch/lock identity). Cover
  reparented descendants, PID reuse, changed groups and panel interruption.
  Do not adopt or terminate foreign/protected processes.
- Companion/Shizuku owns OS-level evidence and narrowly scoped owned-process
  control. PocketHost remains the sole owner of its filesystem mutations:
  cleanup of exact private scratch and unlock only after corroborated full
  termination and unchanged ownership. No direct privileged arbitrary path
  deletion, shell API, auto-replay, watchdog or WAN exposure.
- Legacy/unknown records remain manual. Qualify disposable native process trees
  (including escaped descendants, access denial and still-running children)
  and ownership/replacement fixtures before any production integration.
  Keep optional capabilities disabled/unavailable until actually attested.

Evidence: [A8 proc capability](https://github.com/MichalMatu/local-agent/commit/5c39c2494041869b430e171535b9de6c2f497dca)
confirmed readable owned PID/group/session/start ticks but missing task/children;
the subsequent snapshot-based native descendant test failed.
The unshipped Basic experiment is preserved at
[0c824ad](https://github.com/MichalMatu/PocketHost/commit/0c824ad9fe87707767e6c884481f604af31e20cd).
No Companion APK, Shizuku permission or live service change is made by this handoff.
