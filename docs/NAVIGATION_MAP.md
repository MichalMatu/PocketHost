---
status: active
owner: product
last_reviewed: 2026-12-24
purpose: Current navigation, screen responsibility and contextual link audit
---

# Navigation and screen map

Historical code-derived map at then-LIVE `27cd5d13`, confirmed with navigation.ts, routes.tsx, management-workspaces.ts and service-workspaces.ts (public route definitions also match). Eleven sidebar entries plus contextual destinations grouped into Overview, Hosting and Management; source inventory not interactive acceptance. See [PR2 evidence](PRODUCT_READINESS_2_AUDIT.md). Preserve accepted UX-LOCK. This is an as-of source reference, not a claim about a later LIVE revision or a work order; deferred consolidation requires renewed owner direction.

## Overview

| Menu entry | Route            | Responsibility                                                             |
| ---------- | ---------------- | -------------------------------------------------------------------------- |
| Dashboard  | `/dashboard`     | Host status, trends and summary.                                           |

## Hosting

| Menu entry           | Route                      | Responsibility                                    |
| -------------------- | -------------------------- | ------------------------------------------------- |
| Add project          | `/hosting/new`             | Import from GitHub or choose a runtime directly.  |
| Static websites      | `/sites`                   | Owned catalog, creation and selected website.     |
| Node.js applications | `/projects`                | Owned catalog, creation and selected application. |
| Python applications  | `/projects?runtime=python` | Owned catalog, configuration, releases and logs.  |

The GitHub wizard at `/hosting/new?source=github` keeps the exact commit and
selected directory. Node.js and Python go to their own setup. For an
already-built static site, select the folder with its own `index.html`,
review the exact list of web files, and choose **Import and configure**, then review configuration and explicitly Start. PocketHost
validates that selection again before creating a site. It does not run
a build or create a public link. An unconfirmed result must be checked
in Static websites, not retried blindly.

Manual creation routes: `/sites/new`, `/projects/new` and
`/projects/new?runtime=python`. Node host diagnostics: `/projects/diagnostics`.
The contextual cross-project logs at `/runtime-logs` show Node and Static only;
use the Python application's Logs tab for Python. Legacy `/hosting` and `/services/hosting` redirect to Static websites. `/deployments` is registered as a direct page.

### Selected website

Canonical `/sites/:id`; legacy `/sites?site=:id`. Shared project summary includes verified runtime/release information and guarded lifecycle actions. Tabs accept validated URL queries.

| Tab           | Responsibility                                                     |
| ------------- | ------------------------------------------------------------------ |
| Overview      | Active release, runtime and HTTP facts.                            |
| Files         | Edit/publish HTML, import, download active ZIP, inspect assets.    |
| Deployments   | Immutable releases, preview, restore/prune and deployment history. |
| Traffic       | On-demand traffic metrics and paths.                               |
| Public access | Quick Tunnel state and guarded publication actions.                |
| Logs          | Owned runtime logs.                                                |
| Backups       | Stopped-site backup and reviewed restore staging.                  |
| Settings      | Site identity and guarded archive.                    |

Deployments uses `?tab=deployments` (legacy `versions` accepted according to prior scope). Site archive management leads to Archives; supported guarded backend removal remains separate.

### Selected Node application

Canonical `/projects/:id`; legacy `/projects?project=:id`. Validated `?tab=` query, default Overview. Shared summary retains verified runtime and guarded lifecycle actions.

| Tab                  | Query           | Responsibility                                     |
| -------------------- | --------------- | -------------------------------------------------- |
| Overview             | `overview`      | Runtime/readiness, preparation only when needed.   |
| Source               | `source`        | Import, edit, stage and candidate state.           |
| Dependencies & build | `build`         | Declared/locked inventory and preparation.         |
| Deployments          | `deployments`   | Release and deployment history; rollback review.   |
| Logs                 | `logs`          | Owned project logs.                                |
| Traffic              | `traffic`       | On-demand traffic.                                 |
| Data                 | `data`          | Persistent data, SQLite and scoped backup/restore. |
| Public access        | `public-access` | Publication state and guarded actions.             |
| Settings             | `settings`      | Runtime/access settings and guarded archive.       |

### Selected Python application

Source-defined fixed detail aliases route through `/projects?runtime=python&project=<owned-id>&tab=<validated-tab>`: Overview, Source, Deployments (`deployment`), Logs, Traffic, Public access, Backups, Settings. Current populated interactive detail views remain a Lab qualification gap; the catalog and creation screens were rendered read-only in PR2. No project ID or actual project data in this map.

## Management

| Menu entry  | Route             | Responsibility                                                |
| ----------- | ----------------- | ------------------------------------------------------------- |
| Services    | `/services/cloudflare` | Cloudflare, SSH and MQTT dedicated workspaces. |
| GitHub      | `/github` | Dedicated GitHub connection/repository screen. |
| Local Agent | `/local-agent`    | Dedicated supervisor and task/console/diagnostic workspace.   |
| Android     | `/shizuku`        | Shizuku and Android inventory, phone settings.                |
| Termux      | `/packages`       | Packages, Files, Terminal and Backups.                        |
| Security    | `/security`       | Owner access controls and access to the panel over LAN.       |

### Services

Runit is the diagnostic inventory under Termux (`/termux/diagnostics`), with links to canonical owner modules; it does not add services or duplicate Hosting. Protected and delegated services retain separate ownership boundaries. Contextual service details include `/services/cloudflare`, `/services/ssh`, `/services/mqtt` and `/services/:serviceId`. SSH profiles and terminal session controls are in `/terminal?view=ssh`; dedicated listener controls remain distinct. Cloudflare publication is owned by individual Hosting projects. Legacy `/services/autostart` redirects to Platform; `/services/runit` and `/services/health` redirect to Termux Runit. `/observability` redirects to Termux Processes. No duplicate Services Overview.

### Local Agent

`/local-agent`: Overview, Tasks & activity, Live console, Control and Diagnostics. Preserve real source logs and separate authoritative Git task/result transport. `/agents` remains a registered contextual route.

### System & Tools

Android: `/shizuku`, with contextual inventory and diagnostic sections; legacy `/phone-settings` redirects to `/shizuku?tab=phone-settings`.

| Termux section | Route | Responsibility |
| --- | --- | --- |
| Packages | `/packages` | Package inventory and guarded operations. |
| Files | `/files` | File browser, import and editor. |
| Terminal | `/terminal` | Interactive Termux and SSH profiles. |
| Archives | `/archives` | Retained project archive lifecycle. |
| Project backups | `/project-backups` | Owned project backup inventory. |
| System backups | `/backups` | System/workspace recovery. |
| Platform | `/settings/platform` | Platform and Termux:Boot. |
| Runit | `/termux/diagnostics` | Owned/protected service diagnostic inventory. |
| Processes | `/termux/diagnostics/processes` | Read-only process/telemetry view. |

Legacy `/host` redirects to Packages; `/projects/backups` remains a registered Projects child route.

### Security and platform

- `/security`: owner account and access controls.
- `/security/network`: private gateway and interfaces, with guarded LAN access settings.
- `/settings/platform`: contextual platform screen for Git checkout, GitHub account and Termux:Boot observation.
- The theme selector lives in the header only. The old global Settings routes are not registered or redirected.

Global shell: sidebar/logo, command search and existing appearance controls. `/`, `/termux`, `/system` redirect to Dashboard; other unregistered paths use not-found.

## Remaining consolidation recommendations

See the [current PR2 register](PRODUCT_READINESS_2_AUDIT.md) for verified issues. Preserve accepted navigation and shared UI. The older 3 December audit and consolidation recommendations are historical Git evidence (pre-v1 record retired), not instructions to reopen UX.

## Services responsibility consolidation — current owner feedback

Historical consolidation evidence is preserved at the link above. Current scoped ST-03 regression is recorded in [handoff](HANDOFF_NEXT_CHAT.md); final browser and owner acceptance remain pending. No new service operation, UI change or deployment was performed by updating this map.
