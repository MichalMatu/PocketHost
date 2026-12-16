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

**GitHub Update practical live check — PASS_COMPONENTS_NO_STAGED_PHOTOMAP (16 December 2026).** [A8 read-only result](https://github.com/MichalMatu/pockethost-a8-agent/commit/d0dc9611bc916366782d614ea22dedf2590636f9), task `pockethost-github-update-live-readback-20261216-v1`, exact LIVE `05c1906acd143277fea209e8ad7b79890d18ba2c`. Existing configured GitHub account returned two branches (complete inventory) for `MichalMatu/photomap`; main matched independently observed `d7c46ba6bd6a6c6677e7c5a90ca1cd3ff8f6413f`. Real pinned Python preview returned 850 files, 4,446,893 bytes and a detected entrypoint. Catalog and panel identity unchanged. No staged Python projects were present, so the real staged-commit comparison and browser interaction were not exercised on LIVE; those paths are covered only by focused fixture QA. No staging, execution, deployment, account mutation or new test environment. End this read-only qualification; further real-project lifecycle testing requires a staged project and owner scope. Auto Deploy remains gated. No pending task.

**GitHub Update / S11 manual increment — DEPLOYED_SCOPED (16 December 2026).** A8 LIVE `05c1906acd143277fea209e8ad7b79890d18ba2c`; [focused QA PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/7ce86e2c571ff0373d149011b50c2275e0de20e5) (format, admin types, GitHub account and Python interaction files), [guarded rollout PASS](https://github.com/MichalMatu/pockethost-a8-agent/commit/ee21e15c95aa2f96e2eec079f1b3119dc650c037) (UX-LOCK 277 paths, local/LAN modules and release/archive/backup readbacks, unchanged protected services and hosting). Python Source supports explicit branch-head checks for the staged repository/directory and pinned review of a different SHA, with unchanged commit reported as such. Existing Node manual public GitHub update reused. Branch is not persisted; Python configuration review remains required before staging. Static unchanged. At rollout no live GitHub account call was qualified; subsequent read-only branch and preview evidence is recorded above. Real application update, automatic apply, polling, webhook and automatic rollback remain unqualified. Owner visual/manual acceptance pending. S11 automatic apply remains separately gated: requires explicit per-project source binding and configuration preservation, unattended execution policy, durable deduplication and recovery/rollback qualification. Do not treat this as automatic deployment. No pending task, no docs-only rollout.

Auto Deploy fixture qualification only; real webhooks/external integrations separately gated. **GitHub Update / S11 manual increment (owner continuation, 16 December):** Node already checks public GitHub updates against verified staged files; reuse existing stage/deploy flow. Python staged releases retain repository, commit and directory but not branch. Add explicit read-only branch check in existing Source workspace, compare selected branch SHA with staged commit, and reuse pinned source review for a different SHA in the same repository/directory. A different commit is not proven newer; do not infer branch or fast-forward. Existing configuration must be reviewed before staging; no automatic configuration carryover or deployment, no actual project mutation. Static source ZIP/folder path unchanged. No new backend, polling, webhook, token handling, worker or external exposure. Focused A8 QA and guarded rollout subsequently passed (current checkpoint); automatic apply remains a separate decision. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Sprint 12 — Python/PHP Hosting (DEFERRED AFTER UX-07 — TODO — GATED)

Python later qualified within recorded scope; PHP and further runtime expansion deferred. See [Python contract](PYTHON_HOSTING_PLAN.md). Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).

## Backup & Migration MVP — owner approved 6 December (CLOSED_SCOPED / VISUAL_REVIEW_PARTIAL)

Synthetic export/staging restore and scoped UI deployed; real user-data migration/off-device recovery not certified. FR-04 test-data backup acceptance remains open. Full evidence in [original](https://github.com/MichalMatu/PocketHost/blob/c795109539a217e5233c1981b9e1d5e04e912f3e/docs/DEFERRED_FEATURE_SPRINTS.md).
