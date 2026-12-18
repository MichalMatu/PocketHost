---
status: active
owner: core
last_reviewed: 2026-12-18
purpose: Current PocketHost checkpoint and next bounded work
---

# PocketHost handoff

Start with [AGENTS.md](../AGENTS.md) and [START_HERE.md](START_HERE.md). Resolve current GitHub `main`, A8 LIVE and the paired agent queue independently. This file records the last verified state, not a live health check.

## A8 runtime and acceptance

- Last verified PocketHost LIVE: `e44c8fb3118da7378f1b074925b72007261c30ae` (18 December, 00:28 UTC). Standalone checkout; the paired Galaxy A8 Termux Agent uses private `MichalMatu/pockethost-a8-agent:agent-control`. Preserve the existing registration and protected services.
- [Python repository one-click launch](https://github.com/MichalMatu/PocketHost/pull/9) is on main and deployed on A8 at `3951998c432fdbef6a523073caad95de39955e5a`. Pinned repositories with an unambiguous supported launch plan can stage, prepare, provision and start from one explicit action; Open application still requires verified HTTP readiness. A8 format, typecheck, focused interactions and guarded loopback/LAN readback passed. Incompatible repositories are not certified. Specifically, the observed ChangeDetection.io attempt stopped in preparation and never reserved a port. Its selected source requires feedgen, which has no wheel in its matching PyPI release under the current wheel-only A8 policy. The panel log did not retain an exact pip error; do not replay or manually reset the partial release. No change was made to the project, wheel policy, Companion, services or DNS.\n- Python onboarding UX is [merged to main](https://github.com/MichalMatu/PocketHost/pull/8) and deployed on A8 at `d9634b5c0e7fee6c4db5c7f47f3b49c305796e87`. The Source screen has one pinned-configuration review action; Deployments shows confirmed steps above the form; Settings offers runtime stop verification alongside Archive. Archive still requires verified stopped state and explicit confirmation. Focused QA passed after correcting the draft repository-selector assertion. The guarded local/LAN readback passed after reloading only the panel, preserving hosted applications, archives, backups and protected services. No production service, DNS, migration, or Companion rollout.
- Panel screenshot UX batch deployed to Standalone at `071b80e0ad4a32708c6898a7c8bdeb492f9a552f`. The targeted format, docs, type, Node and UI checks passed after the exact Static pending-state test was corrected; this is not a full regression pass. After reloading only the panel, loopback and LAN served the updated routes and modules, including the earlier Local Agent fix. Hosted projects, archives, backups and protected services were unchanged. The deployed batch is [merged to main](https://github.com/MichalMatu/PocketHost/pull/7). No Companion, production service, DNS or migration changes.
- Local Agent loading HTML hotfix: [focused QA on the serving base](https://github.com/MichalMatu/pockethost-a8-agent/commit/d4d122100324160ac25f97fc9df8bf8c5333425a) and [guarded Standalone rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/b1e136a2ea1c1cb6a61ac93f381d13501f8cedd9) passed. The same change is on main at `cc1594eb7baf7c626c5f087d471ee08f0f75aa97`. Only the Local Agent metric markup and its test changed on A8. Local/LAN readback served the corrected module; hosting, protected services and data inventories remained unchanged. This is not acceptance of the separate screenshot or Companion candidate.
- Archive-first iteration deployed in scope. [Focused QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/d635de7d8808a8ad06b8eec210bc0df3b0cd893a) and [guarded rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/353cdd4800297c01f7eb864f7111961ed063de7f) passed. Static, Node and Python settings archive rather than delete. Permanent deletion belongs in Archives with exact ownership and confirmation, not directly in Settings. No real owner lifecycle mutation was certified.
- Remote Git housekeeping removed 18 confirmed merged branches. The shared legacy QA checkout contains unpublished work and was deliberately untouched. Use the clean verified QA checkout for subsequent work, not the legacy checkout.
- Python manual GitHub Update is qualified in scope, not automatic deployment. Never infer an update from a different SHA alone. Preserve the existing application configuration review. See the [historical checkpoint](https://github.com/MichalMatu/PocketHost/blob/be6622ea1b940fa878a50d9bc10484ae0e886253/docs/HANDOFF_NEXT_CHAT.md) for all receipts, exact prior SHAs and limitations.

## Failed Python preparation archive — 17 December

[PR #10](https://github.com/MichalMatu/PocketHost/pull/10) merged to main at `77837d350d7d8fe6403be2ec304e4859861c4b29`. A never-provisioned, source-attested draft with an owned partial venv and no preparation-session marker or other preparation artifacts can be archived and restored without deleting its files. Unknown provisioning, frontend scratch and unresolved sessions remain blocked. Active draft deletion and wheel-only package policy are unchanged.

- Main-based QA `c7c3e02f029f6a004bf68f58813603d22686c292` and exact LIVE-based QA `5b12dee3ddd1490757ffeeb853d53d0e2dba8926`: format, root types and focused archive/runtime tests PASS. Identical four changed files; separate live-base candidate intentionally excludes unrolled Shizuku changes on main.
- A8 rollout task `pockethost-a8-python-failed-preparation-archive-rollout-20261217-v1`: UX-LOCK PASS (290 paths), package/runtime and account preflight PASS, but SSH managed-key readback mismatch stopped before panel stop or source switch. That attempt did not deploy. The later [guarded rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/98a1414ddedd68f856b077d542d899efb1ad2768) verified local/LAN SSH in shared-key mode and successfully deployed the exact live-base revision `5b12dee3ddd1490757ffeeb853d53d0e2dba8926`. No real-data archive operation, DNS change or unrelated rollout was performed.

## Python panel UX-02 — 18 December

[Guarded Local Agent rollout](https://github.com/MichalMatu/pockethost-a8-agent/commit/433733ed9c12270bf61c89b0c2896adc44d66861) served exact revision `e44c8fb3118da7378f1b074925b72007261c30ae` on loopback and LAN. The Deployments progress indicator moved above the form, missing ports are no longer displayed, Python Source layout was tightened, and Settings points to **Stop and verify** for an unknown runtime. Runtime and archive ownership checks are unchanged.

- Format and admin types passed on `2b491a5f8cf9f993ae2940cf46b73141d1358913`. Fifteen of sixteen initial UI tests passed; the Recovery test timed out while the lazy workspace was still loading. The [test-only follow-up](https://github.com/MichalMatu/pockethost-a8-agent/commit/7aaf4fdc8f7c5bbf8a006a5597b3ac045ca26779) passed focused format and Recovery interaction checks at the deployed revision, with no product-code change between the two revisions.
- UX-LOCK 290/290, protected SSH/MQTT, and project/release/archive/backup inventories were verified unchanged across the panel refresh. Owner visual acceptance remains open; no real project lifecycle action or migration was run.
- The exact UX-02 revision is retained in the verified A8 checkout and is not on GitHub main as of this checkpoint. Preserve that candidate and reconcile its scoped diff against current main before any future replacement of the LIVE source. Do not equate the current main tree with the deployed tree.

## Python onboarding and the IleStoi trial

The follow-up addresses three observed issues: exit after a failed first start could leave a project stuck in Unknown; deployment showed too little progress; editing the configuration asked for the repository again. This source update is not a rollout receipt.

- For the usual first installation, select the pinned GitHub source, review the detected Python configuration, and use **Deploy & start**. Save without starting remains available. Advanced settings hold application-specific initialization and storage; source analysis never executes the application.
- Progress follows confirmed preparation, provisioning and starting. A refusal or uncertain response needs a readback and Logs before another request. A failed exit is not evidence that the first start succeeded.
- **Stop and verify** checks the selected unit, process and port before an abandoned start can be settled. Archive still requires a verified stopped state. Do not edit lifecycle files, adopt a foreign process, or bypass the archive checks.
- Current isolated trial: `ilestoi` on A8, pinned IleStoi source `5f42a597ea7a27b702b7cad970808bef515848ad`. Separate from public production. Use an empty, project-owned SQLite database for the first run. Verify local HTTP, readiness and homepage before starting a temporary HTTPS tunnel for that application only. Do not expose the PocketHost admin panel, copy production data or change named domains/DNS. A trial against a real data copy and final synchronized cutover are separate stages.

## Before the next deployment

1. Reattest exact main, clean standalone LIVE and paired agent queue. Use the existing verified QA checkout, exact SHA, scoped checks and immutable result.
2. Keep the immutable UX-LOCK, process ownership, rollback object, protected services and catalog/backup readbacks. Do not repeat completed broad QA or run old A8 DEV deploy scripts.
3. Deploy the approved exact change once, then verify the panel and unchanged protected services. No docs-only redeploy. Release-source and live-state proofs are separate.
4. Keep FR-04D owner journey separately open and physical reboot/install qualification deferred. FR-05, whole-product release and public migration are not implied by this checkpoint.

See [quality gates](QUALITY_GATES.md), [guarded iteration](DEV_ITERATION.md) and [Python hosting](PYTHON_HOSTING_PLAN.md). [Archived full handoff](https://github.com/MichalMatu/PocketHost/blob/be6622ea1b940fa878a50d9bc10484ae0e886253/docs/HANDOFF_NEXT_CHAT.md) retains the prior detailed evidence.
