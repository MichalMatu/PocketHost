---
status: historical
owner: product
last_reviewed: 2026-12-14
purpose: Closed and deferred feature sprint evidence; no new scope
---

# Deferred post-UX feature backlog

Historical sprint scope and acceptance evidence: [immutable original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md). Current next steps only in [handoff](HANDOFF_NEXT_CHAT.md) and [roadmap](ROADMAP.md). No migration, public admin or Cloudflare changes without applicable owner scope. Preserve independent external services and old tunnels/DNS.

## Sprint 8 — HTTP performance and traffic latency (BACKEND AND UI DEPLOYED_SCOPED)

Scoped HTTP performance and traffic latency deployed; further work only for a measured blocker. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Sprint 9 — File Manager Pro and project dependencies (S9A CLOSED_SCOPED — S9B.1–4 DEPLOYED_SCOPED — S9B.5 DEFERRED — S9C DEPLOYED_SCOPED)

File Manager/dependency increments scoped deployed; S9B.5 deferred. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Sprint 10 — Monitoring and optional notifications (CLOSED_SCOPED — external delivery DEFERRED)

Monitoring scoped closed; real external notification delivery deferred. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Sprint 11 — GitHub Auto Deploy (S11A–B FIXTURE_PASS — actual integration GATED)

Auto Deploy fixture qualification only; real webhooks/external integrations separately gated. **GitHub Update / S11 manual increment (owner continuation, 16 December):** Node already checks public GitHub updates against verified staged files; reuse existing stage/deploy flow. Python staged releases retain repository, commit and directory but not branch. Add explicit read-only branch check in existing Source workspace, compare selected branch SHA with staged commit, and reuse pinned source review for a different SHA in the same repository/directory. A different commit is not proven newer; do not infer branch or fast-forward. Existing configuration must be reviewed before staging; no automatic configuration carryover or deployment, no actual project mutation. Static source ZIP/folder path unchanged. No new backend, polling, webhook, token handling, worker or external exposure. Focused A8 QA and guarded rollout pending; automatic apply remains a separate decision. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Sprint 12 — Python/PHP Hosting (DEFERRED AFTER UX-07 — TODO — GATED)

Python later qualified within recorded scope; PHP and further runtime expansion deferred. See [Python contract](PYTHON_HOSTING_PLAN.md). Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Backup & Migration MVP — owner approved 6 December (CLOSED_SCOPED / VISUAL_REVIEW_PARTIAL)

Synthetic export/staging restore and scoped UI deployed; real user-data migration/off-device recovery not certified. FR-04 test-data backup acceptance remains open. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).
