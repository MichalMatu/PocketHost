---
status: active
owner: core
last_reviewed: 2026-12-24
purpose: Latest verified state, scoped evidence and acceptance limits (not a queue)
---

# PocketHost handoff

## Last confirmed state

**Closed owner scope (24 December, 01:05 CET):** IleStoi, PhotoMap, exact Cloudflare cleanup and scoped safe storage cleanup verified complete. No pending task; all further development frozen until owner writes the next scope.

- **Panel:** exact LIVE `d83c54f95ad98048f3bc631b6df113b2f5971ce8`, rollback `6eb643ba`; guarded activation, targeted QA/types/lint, UX-LOCK 379/379, 63 assets and independent local/public continuity passed. Public v1 application source matches the verified LIVE code; public commit identity and v1 QA tooling differ. Separate alias retirement candidate `298fb122686cd7f755212a25021f54833ae0f88a` source QA PASS, not activated.
- **IleStoi:** actual A8 restored DB and 1,601 photos matched final stopped S22 original. Owner local UI accepted, apex CNAME transferred preserving record identity and unrelated records. Public ready/root and photo/API checked. Exact native release `r-0c945397eaeb401d8ea2d1ba4896236d`, port 19400. Owner entered admin password locally, confirmed panel available; local and public status admin enabled/anonymous 401, password never read. Original S22 app stopped and old connector retired with persistent down marker; source data preserved. Do not route to a stale writer after new production writes.
- **PhotoMap:** unchanged exact source `e6c3a877a24fdcc36508ec503f78e5d758b9195d`; 2,196 media files / 4,238,560,670 B SHA verified through USB and independently on A8. Final Pi quiesced media metadata and DB SHA unchanged, SQLite integrity PASS, 195 places / 1,082 photos. First start failed due Alembic relative DB URL; explicit database URL in immutable configuration fixed isolated migration test and native runtime. Exact `r-4ff77149af6b4f5aa28397512bf49272` running port 19401, owner admin GET200, anonymous401, map 195, photo/thumb digest match. Exact apex CNAME transferred; independent A8 and Mac public health/root200 and CF-Ray; A8 actual public media digest match. Original Pi app stopped, source retained. No code edit on Pi or PhotoMap main required for operational fix.
- **Cloudflare:** 4 retained zones; exactly 2 tunnels: one healthy shared A8 app connector for both `ilestoi.pl` and `photomap.pl`, separate protected `panel.dlugostoi.pl`. Seven exact obsolete routing CNAMEs removed (18→11 DNS; all others preserved), three reviewed legacy tunnels disconnected with zero DNS/private routes then deleted, independent list verified. Both primaries HTTPS200; external anonymous panel Access redirect 302. All four zones expose available unused first-level names, 2/24 local named slots used; no synthetic DNS record created. [Contract](CLOUDFLARE_ROADMAP.md).
- **Capacity:** scoped safe cleanup reclaimed 992,014,336 B of regenerable Node cache and 786,497,536 B of prepared frontend scratch (three exact trees), all live/rollback release source and venv proofs preserved. Last free 3,670,604 KiB (~3.76 GB). QA source, guest/runtime dependencies, original devices, real data and reference backups retained; further cleanup requires new scope and independent recovery evidence.

## Current A8 state

One native panel, owner-protected LAN/remote viewing parity sampled; unauthenticated LAN API 401 and remote origin 403 previously verified. No complete signed-in browser or physical device/boot acceptance. Static/Node/Python scoped exact lifecycle tests and selected recovery pass; 64 installed/runtime is not concurrency.

## Evidence and limits

Both primary public services and owner admin verified on A8; Cloudflare and scoped storage cleanup complete. No source reset, unrelated DNS/account changes or stale-origin rollback. No active executor work. [Validation follow-ups](VALIDATION_FOLLOWUPS.md#blocked-work) owns deferred gates.

## Verified UX and scope

FR-04D/FR-05, clean install, Android reboot, off-device restore, broad signed-in interaction, full public-hosting certification and deferred feature work remain unqualified or out of current scope. Scoped PR2 and UX-LOCK evidence stays valid only for the exact measured inputs. See [quality](QUALITY_GATES.md), [audit](PRODUCT_READINESS_2_AUDIT.md). Previous complete version (immutable) (pre-v1 record retired) preserves previous handoff details; the migration receipts and chronology (pre-v1 record retired) are historical, not a second plan.

## Next bounded work

[Resume here](NEXT_STEPS.md#resume-here).

Historical section anchors below refer to the immutable prior handoff linked above; no active work.

### Prior served qualification (before RA-T01)

### Earlier shared panel baseline

### Previous pilot (superseded)

## Historical PH-03 pilot browser evidence

## Combined candidate: native GitHub and Local Agent

## Combined candidate: Python Source QA

## Staged D2 and audit evidence (23 December)

## D3 integrated release evidence (23 December, 06:21 CET)

## A2 measured cost and deployed correction (23 December)

## A3 native lifecycle and grouped release (23 December, 07:25–07:28 CET)

## A3/A4 resource and durable state (23 December, 08:16 CET)

## A5 bounded source acquisition (23 December, 08:33 CET)

## A6 backup quality and inventory (23 December, 09:00 CET)

## A7 document frame protection (23 December, 09:32 CET)

## A8 reviewed Python requirements (23 December, 09:42 CET)

## A9 transport measurement (23 December, 09:46 CET)

## D3/R1 actual native update and rollback (23 December, 09:54 CET)

## R4 read-only Lab tooling (23 December, 10:07 CET)

## R3/A6 grouped reserve release (23 December, 10:32 CET)

## A3 bounded native resource observation (23 December, 10:38 CET)

## A8 installer source identity (23 December, 10:44 CET)

## A6/A7 grouped final residual release (23 December, 11:09 CET)
