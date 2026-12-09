---
status: draft
owner: core
last_reviewed: 2026-12-09
purpose: Isolated S12 Python Hosting implementation preparation
---

# Python Hosting — S12 preparation

**Preparation only.** Source base `2d00f261846419df412f31e91df3b2c6fa949a09`; re-resolve main and reconcile with CL-02–07 after baseline acceptance before implementation. This branch must not alter A8 live/QA checkout, enqueue competing tasks, deploy, publish domains, or merge into main during the existing acceptance work.

## Scope

One generic trusted Python application type, not app-specific hosting or a PHP sprint. Reuse existing GitHub intake/review, ownership, release, logs, readiness, lifecycle, backups and UI patterns where semantics actually match. The existing `python` capability in `src/shared/hosting-platform.ts` is declarative only.

## Real acceptance candidates

| Contract | IleStoi | PhotoMap |
| --- | --- | --- |
| Source | [ilestoi](https://github.com/MichalMatu/ilestoi) | [photomap](https://github.com/MichalMatu/photomap) |
| Entry | root `server.py` | root `server.py` (FastAPI/Uvicorn, startup Alembic migrations) |
| Dependencies | root `requirements.txt`; Pillow, ReportLab, OpenCV, NumPy | `backend/requirements.txt`; SQLModel, Pillow, Uvicorn standard extras, etc. |
| Build | no frontend production build established as required | `frontend/package.json` + lockfile; TypeScript/Vite build served by Python |
| HTTP | `WRECKSCANNER_HOST`, `WRECKSCANNER_PORT`; `/api/health/live`, `/api/health/ready` | `PHOTOMAP_SERVER_HOST`, `PHOTOMAP_SERVER_PORT`; `/health` |
| Data | SQLite, public/private photo trees and local app configuration | `PHOTOMAP_DATA_DIR`, `DATABASE_URL`, `PHOTOMAP_STORAGE_DIR`; public/private media |
| Runtime evidence | native Termux Python 3.14 on another host, not A8-qualified | historical S22 Debian PRoot Python 3.11 POC, not A8-qualified |

Use clean synthetic data and separate ports/owned directories. No customer data transfer or production service adoption. Never copy secrets or production databases into source/Git. Preserve application privacy controls. PhotoMap startup mutates its own database through migrations, so a release rollback alone cannot establish data rollback.

## Ordered slices after baseline acceptance

1. **PY-01 runtime qualification:** inspect A8 ABI, Python version, existing packages, available disk/RAM; compare native venv feasibility against existing PhotoMap PRoot evidence; validate exact dependencies and startup for a minimal fixture, then IleStoi and PhotoMap separately. No global package changes or PRoot installation without scope review.
2. **PY-02 source and release contracts:** generic bounded source tree review, selected commit/directory, Python entrypoint and requirements path, interpreter profile, optional frontend build, explicit environment mapping, readiness path and persistent-data contract. Review existing Node source limits (including `server.mjs` assumptions) rather than pretending Python is Node. Verify native compiled dependency compatibility, failure/timeout and incomplete build behavior.
3. **PY-03 owned runtime:** reuse proven runit ownership primitives and guarded lifecycle; isolated per-release environment, atomic prepared release selection, port ownership, bounded logs, readiness, stop/start/restart and rollback. No new supervisor. Test refusal, failed build, failed readiness, foreign PID and persistence across update. Verify database migration compatibility separately.
4. **PY-04 integration:** typed API and project catalog, source/release/persistent data and backup projections. Reuse existing GitHub selection and review semantics; keep Node/Static contracts backward-compatible. No raw secrets in UI/logs.
5. **PY-05 feature-local UX:** Add project shows Python application with existing Card/Button/layout conventions; GitHub import follows existing repository/branch/directory review flow. Use Node project summary and accepted Static/Node parity for actions (Open application, Start/Restart, Stop, Rollback, Verify HTTP), Source, Dependencies & build, Deployments, logs and data only where supported. No new design system, global styles, shared component edits, duplicate menus, custom CSS or UX-LOCK bypass. Existing navigation is frozen; any required exception must be narrowly reviewed by owner before implementation.
6. **PY-06 A8 acceptance:** exact-SHA targeted QA through paired A8 Local Agent, non-overlapping reservation, no competing checkout use. Qualify generic fixture then both clean real-source candidates in owned isolated projects. Reuse existing visual geometry checks at 390/768/1440, honest state/refresh/error parity. No deployment until baseline acceptance and guarded live preflight.

## Code map

- `src/shared/hosting-platform.ts`, `src/shared/hosting-registry.ts`: declared capability/ownership-neutral registry.
- `src/modules/host/node-project-host.ts`, `node-runit-host.ts`, `node-runit-records.ts`, `node-runit-storage.ts`, `node-runit-probes.ts`: release and ownership references.
- `apps/admin/plugins/node-project-api.ts`: typed host API integration reference.
- `apps/admin/src/app/hosting/add-project-page.tsx`, `github-node-selection.ts`: onboarding reference.
- `apps/admin/src/app/projects/views/node-project-summary.tsx`, project controllers and existing interaction tests: accepted project presentation reference.

## Explicit non-goals

Public domain/DNS/Cloudflare cutover, migrating production data, public panel access, untrusted isolation, PHP, unrelated refactors, changing existing Static/Node behavior, altering the accepted UX baseline. No runtime or UX acceptance is claimed by this document.
