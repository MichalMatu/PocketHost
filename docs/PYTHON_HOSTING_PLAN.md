---
status: active
owner: core
last_reviewed: 2026-12-09
purpose: Isolated S12 Python Hosting implementation preparation
---

# Python Hosting — S12 preparation

**Owner-authorized Python Hosting development.** Previous baseline accepted on 9 December 2026 (CL-01–07 CLOSED_SCOPED). Reconciled with main `daab58b42ae76cbb6632ff4ec9c33261c0b4c771`; qualified A8 LIVE `4d7ace037339b3d0c6a3c310565498d2ad1e33a3` as recorded by the preceding owner-acceptance receipt. Re-attest live/queue before device work. Keep feature work isolated; no public publication or live deployment during source/runtime qualification.

## Scope

One generic trusted Python application type, not app-specific hosting or a PHP sprint. Reuse existing GitHub intake/review, ownership, release, logs, readiness, lifecycle, backups and UI patterns where semantics actually match. The existing `python` capability in `src/shared/hosting-platform.ts` is declarative only.

## Onboarding and runtime direction

Retain the existing Add project entry and its first three cards. Append a fourth card, Python application. GitHub is an intake method, not a runtime type. Both top-level GitHub import and Source inside a selected project reuse the same repository/branch/directory/commit review; the latter has a known project type. Suggest Static, Node or Python using actual entrypoints, manifests and build structure, not filename presence alone. For example, a Vite frontend alongside a Python server belongs to Python Hosting; a frontend-only npm build is not necessarily a Node server. Ambiguous selections remain editable and must not trigger installation on detection alone.

After the owner reviews the detected plan, prepare dependencies, optional frontend build, owned port/data and service, then deploy and verify with the fewest necessary interactions. Stop at concrete missing prerequisites (native packages, secrets, ambiguous entrypoint) and allow correction/resume; no guessed credentials or hidden installation of host packages. Preserve current Node and Static flows.

Keep runtime/lifecycle separate from HTTP-specific port allocation, readiness, LAN/public links and traffic. Python Hosting is the first HTTP consumer, not a generic process manager yet. Later Applications may reuse runtime adapters for persistent non-HTTP Python/Node workers; Laboratory is a separate future scope for bounded one-shot runs and experiments, not the existing developer Test Lab. See [architecture](ARCHITECTURE.md).

## MVP prerequisite installation and reproducibility

Owner requirement (9 December): every necessary runtime dependency must be installable from PocketHost or, at minimum for MVP, documented in a complete reproducible setup guide. Reuse the existing Packages workspace and project Dependencies & build workflow. Detect installed versions and runtime availability; expose only missing prerequisites, with an explicit install action and verified completion, without silently changing unrelated host packages. Shared runtime setup is once per host/profile; each project release gets its own venv and dependency receipt. Native Python/pip and optional Debian/PRoot are distinct profiles, not mandatory duplicate installations. Record exact package names/versions, rootfs source and architecture, guest Python/venv/OS packages, dependency pins, frontend toolchain, supported installation commands, disk requirements, failure/recovery and readback. A clean-host setup guide and reproducible qualification are MVP acceptance requirements; panel automation is preferred where existing contracts support it without UX-LOCK exceptions.

## Real acceptance candidates

| Contract         | IleStoi                                                                           | PhotoMap                                                                          |
| ---------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Source           | [ilestoi](https://github.com/MichalMatu/ilestoi)                                  | [photomap](https://github.com/MichalMatu/photomap)                                |
| Entry            | root `server.py`                                                                  | root `server.py` (FastAPI/Uvicorn, startup Alembic migrations)                    |
| Dependencies     | root `requirements.txt`; Pillow, ReportLab, OpenCV, NumPy                         | `backend/requirements.txt`; SQLModel, Pillow, Uvicorn standard extras, etc.       |
| Build            | no frontend production build established as required                              | `frontend/package.json` + lockfile; TypeScript/Vite build served by Python        |
| HTTP             | `WRECKSCANNER_HOST`, `WRECKSCANNER_PORT`; `/api/health/live`, `/api/health/ready` | `PHOTOMAP_SERVER_HOST`, `PHOTOMAP_SERVER_PORT`; `/health`                         |
| Data             | SQLite, public/private photo trees and local app configuration                    | `PHOTOMAP_DATA_DIR`, `DATABASE_URL`, `PHOTOMAP_STORAGE_DIR`; public/private media |
| Runtime evidence | native Termux Python 3.14 on another host, not A8-qualified                       | historical S22 Debian PRoot Python 3.11 POC, not A8-qualified                     |

Use clean synthetic data and separate ports/owned directories. No customer data transfer or production service adoption. Never copy secrets or production databases into source/Git. Preserve application privacy controls. PhotoMap startup mutates its own database through migrations, so a release rollback alone cannot establish data rollback.

## Isolated preparation checkpoint

Source-only preparation on the feature branch is reconciled with the accepted baseline. The independent `src/shared/python-source-plan.ts` contract suggests paths, recognizes the two candidate layouts (including IleStoi's root npm test tooling), and validates explicit source selections. Thirteen named tests in `tests/quality/python-source-plan.test.mjs` passed in focused A8 source QA at `2f3f6be75cee4f97ce1ca4b6276723b2df7566b6` ([receipt](https://github.com/MichalMatu/local-agent/commit/87efe8ba40d9679155f92ec5905c152929126457)); format, docs, Markdown and root TypeScript passed. Unchanged structure, boundaries and lint carry forward from preceding scoped receipts. No integration into the current GitHub importer, HTTP runtime, UI or deployed code is claimed.

A8 read-only preflight PASS ([receipt](https://github.com/MichalMatu/local-agent/commit/7d3c05ec0c35a00910cd903fbcff05926d40bd92)): Python 3.14.10, Android ARM64, venv and ensurepip modules present, pip module absent; Clang, make and pkg-config not installed. About 13.4 GiB free disk and 1.9 GiB available RAM at observation. The panel was reachable and the qualified LIVE checkout unchanged. This inventory does not establish native wheel compatibility or a working venv bootstrap.

Next gate under the A8 reservation:

- Preserve the reconciled main base and current QA/UX gates. Resolve exact candidate SHA and live ownership/queue before issuing each task.
- Source-only focused QA complete; do not deploy this slice.
- Isolated native venv creation and loopback HTTP fixture PASS ([receipt](https://github.com/MichalMatu/local-agent/commit/91b0a04491327d37cf6a2aa266107463863dade3)). Offline ensurepip failed because the bundled pip wheel is absent. Official pinned pip 26.2.2 wheel bootstrap in disposable venv PASS ([receipt](https://github.com/MichalMatu/local-agent/commit/b8b39b9978ceb209fc1942e74b0f77ea57b6fd14)); SHA-256 `fd7f4dfa8190e014013b9f08f3e973f4e4c26ffd179a204895533a7254813a70`. The installed A8 interpreter's wheel tags reject all published wheels for Pillow 12.2.0/12.3.0, OpenCV 5.0.0.93 and NumPy 2.5.0; source distributions exist. Other inspected direct requirements have matching pure-Python wheels, but transitive resolution and runtime imports are unqualified.
- Keep native venv for compatible workloads. Prefer evaluating a managed Debian ARM64 PRoot profile for the two real candidates, rather than installing a native compiler/Rust stack or changing application pins. PhotoMap's historical `scripts/termux-dev.sh` and `docs/termux-poc-toolkit.md` describe Debian 12 ARM64 and Python 3.11 on S22, not A8. A8 read-only simulation and Linux wheel metadata review PASS ([receipt](https://github.com/MichalMatu/local-agent/commit/7e5bf5389132d9c12180ce184601c02a041c34a2)). APT proposes exactly five new packages (`proot`, `proot-distro`, `libandroid-shmem`, `libtalloc`, `python-pip`), zero upgrades/removals with no recommends. Published manylinux ARM64 wheels exist for the inspected Pillow, OpenCV and NumPy pins; Debian 12/Python 3.11 is the initial candidate (IleStoi selects NumPy 2.3.5 on 3.11). This is metadata, not dependency resolution or startup proof. Owner approved all necessary Python Hosting installations on 9 December 2026, including the five host packages and dedicated Debian ARM64 QA rootfs; approval is limited to this feature and its required dependencies, not unrelated upgrades or production changes. Host prerequisites installed and readback PASS ([receipt](https://github.com/MichalMatu/local-agent/commit/3763aaa321baa528cfc485c8d40ebb0d248e748e)): `proot=5.1.107.104`, `proot-distro=5.11.0`, `libandroid-shmem=0.7`, `libtalloc=2.5.0`, `python-pip=26.3-1`. Initial archive download failed with HTTP 404; `apt-get update` refreshed indexes without changing installed packages, followed by a fresh exact five-package simulation and installation with no upgrades/removals. Added disk usage 10.9 MB. PRoot-Distro 5.11 supports digest-pinned OCI images; use one named dedicated Debian 12 ARM64 QA rootfs and record the selected digest. Dedicated QA rootfs `pockethost-python-qa` installed and isolated login PASS ([receipt](https://github.com/MichalMatu/local-agent/commit/91a85714308e7d8da78bfe8e13893d00799e6686)): official `debian:12-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e`, ARM64 manifest `sha256:2c7d65beae867ab7d97e2dac88cd42dc17224fe1bc8e763c350bc2ce34962a1f`, Debian 12, glibc 2.36. Rootfs provisioning used `proot-distro install --name pockethost-python-qa --architecture aarch64` with the pinned image reference and `proot-distro login --isolated pockethost-python-qa`. PRoot is not a security sandbox for untrusted code. Guest Python and dependency resolution remain unqualified; next install only required guest packages and verify separate venvs. No production data, public listeners or live service changes. Do not accumulate unqualified runtime adapters. GitHub listing integration must obtain regular-file evidence for selected nested directories at the pinned commit; filenames alone do not prove HTTP capability.

## Selective upstream reuse (source review, 9 December)

- [TermuxPanel pinned MIT source](https://github.com/himalayladha/termux-hosting-panel/tree/0d6ce220885694e62707c9efd37a7af11afc3154): `backend/services/process.service.js` launches Python scripts or Uvicorn module targets with explicit args; `templates/python/app.py` is a standard-library HTTP starter. Reuse these simple launch and fixture patterns, not the in-memory child-process supervisor, inherited global environment or default public-interface binding. `backend/services/packages.service.js` uses global pip commands; do not copy this behavior into release-scoped environments.
- [Official Termux services](https://github.com/termux/termux-services): reuse existing runit management rather than creating another supervisor.
- [Heroku Python buildpack](https://github.com/heroku/heroku-buildpack-python) and [Dokku process model](https://dokku.com/docs/processes/process-management/): useful precedents for explicit Python version, dependency detection, web versus worker commands. Do not install their container/buildpack infrastructure on A8.
- Existing IleStoi Termux launcher and PhotoMap Termux/PRoot development scripts are the most relevant application-specific evidence; qualify the native interpreter and compiled dependencies on A8 first.

No upstream code copied or executed. If source is reused later, record exact upstream SHA/file and preserve required license notices. Keep the existing PocketHost onboarding and supervisor; use proven tools rather than implementing pip, venv or runit substitutes.

## Ordered implementation slices

1. **PY-01 runtime qualification:** inspect A8 ABI, Python version, existing packages, available disk/RAM; compare native venv feasibility against existing PhotoMap PRoot evidence; validate exact dependencies and startup for a minimal fixture, then IleStoi and PhotoMap separately. Necessary additions approved by owner; verify planned scope, preserve current packages and services, document reproducible installation.
2. **PY-02 source and release contracts:** generic bounded source tree review, selected commit/directory, runtime-specific executable and argument list (no arbitrary shell expansion), Python entrypoint and requirements path, interpreter profile, optional frontend build, explicit environment mapping, readiness path and persistent-data contract. Review existing Node source limits (including `server.mjs` assumptions) rather than pretending Python is Node. Verify native compiled dependency compatibility, failure/timeout and incomplete build behavior.
3. **PY-03 owned runtime:** reuse proven runit ownership primitives and guarded lifecycle; isolated per-release environment, atomic prepared release selection, port ownership and HTTP readiness at the hosting boundary, bounded logs, process ownership, stop/start/restart and rollback. Avoid requiring HTTP in generic runtime primitives. No new supervisor. Test refusal, failed build, failed readiness, foreign PID and persistence across update. Verify database migration compatibility separately.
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

Public domain/DNS/Cloudflare cutover, migrating production data, public panel access, untrusted isolation, PHP, non-HTTP Applications implementation, Laboratory implementation, unrelated refactors, changing existing Static/Node behavior, altering the accepted UX baseline. No runtime or UX acceptance is claimed by this document.
