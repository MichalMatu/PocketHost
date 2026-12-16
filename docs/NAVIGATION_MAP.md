---
status: active
owner: product
last_reviewed: 2026-12-09
purpose: Current navigation, screen responsibility and contextual link audit
---

# Navigation and screen map

Code-derived map at A8 LIVE `1f48b631eb19adbfef05437e6afbb1a8276c2a90` (same runtime tree as 9 December main). Verified against [navigation](../apps/admin/src/config/navigation.ts), [routes](../apps/admin/src/config/routes.tsx), [management workspaces](../apps/admin/src/config/management-workspaces.ts) and [service workspaces](../apps/admin/src/config/service-workspaces.ts). Ten sidebar destinations in three groups. This is not a new browser or functional acceptance result. Conditional actions require the relevant verified state and permissions. Preserve accepted UX-LOCK; no proposed navigation redesign.

## Overview

| Menu entry | Route            | Responsibility                                                             |
| ---------- | ---------------- | -------------------------------------------------------------------------- |
| Dashboard  | `/dashboard`     | Host status, trends and summary.                                           |
| Monitoring | `/observability` | Termux-visible processes and telemetry; diagnostics and project log links. |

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
review the exact list of web files, and choose **Import & start**. PocketHost
validates that selection again before creating a site. It does not run
a build or create a public link. An unconfirmed result must be checked
in Static websites, not retried blindly.

Manual creation routes: `/sites/new`, `/projects/new` and
`/projects/new?runtime=python`. Node host diagnostics: `/projects/diagnostics`.
The contextual cross-project logs at `/runtime-logs` show Node and Static only;
use the Python application's Logs tab for Python. Legacy `/hosting`,
`/services/hosting` and `/deployments` redirect to Static websites.

### Selected website

Canonical `/sites/:id`; legacy `/sites?site=:id`. Shared project summary includes verified runtime/release information and guarded lifecycle actions. Tabs accept validated URL queries.

| Tab           | Responsibility                                                     |
| ------------- | ------------------------------------------------------------------ |
| Overview      | Active release, runtime and HTTP facts.                            |
| Files         | Edit/publish HTML, import, download active ZIP, inspect assets.    |
| Versions      | Immutable releases, preview, restore/prune and deployment history. |
| Traffic       | On-demand traffic metrics and paths.                               |
| Public access | Quick Tunnel state and guarded publication actions.                |
| Logs          | Owned runtime logs.                                                |
| Backups       | Stopped-site backup and reviewed restore staging.                  |
| Settings      | Site identity and guarded stopped-site removal.                    |

Versions uses `?tab=deployments` (also accepts `versions`). Site removal returns to the catalog.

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
| Settings             | `settings`      | Runtime/access settings and guarded removal.       |

## Management

| Menu entry  | Route             | Responsibility                                                |
| ----------- | ----------------- | ------------------------------------------------------------- |
| Services    | `/services/runit` | Owned and protected service inventory and contextual details. |
| Local Agent | `/local-agent`    | Dedicated supervisor and task/console/diagnostic workspace.   |
| Android     | `/shizuku`        | Shizuku and Android inventory, phone settings.                |
| Termux      | `/packages`       | Packages, Files, Terminal and Backups.                        |
| Security    | `/security`       | Owner access controls and access to the panel over LAN.       |

### Services

Runit owns lifecycle, autostart, logs, source and archived workers plus manual health/recovery. Protected and delegated services retain separate ownership boundaries. Contextual service details include `/services/cloudflare`, `/services/ssh`, `/services/mqtt` and `/services/:serviceId`. SSH profiles and terminal session controls are in `/terminal?view=ssh`; dedicated listener controls remain distinct. Cloudflare publication is owned by individual Hosting projects. Legacy `/services/autostart` redirects to Platform; `/services/health` redirects to Services. No duplicate Services Overview.

### Local Agent

`/local-agent`: Overview, Tasks & activity, Live console, Control and Diagnostics. Preserve real source logs and separate authoritative Git task/result transport. `/agents` remains a registered contextual route.

### System & Tools

Android: `/shizuku`, with contextual inventory and diagnostic sections; legacy `/phone-settings` redirects to `/shizuku?tab=phone-settings`.

| Termux section | Route       | Responsibility                                                   |
| -------------- | ----------- | ---------------------------------------------------------------- |
| Packages       | `/packages` | Package inventory and guarded package operations.                |
| Files          | `/files`    | File browser, import and editor.                                 |
| Terminal       | `/terminal` | Interactive Termux terminal and SSH profiles.                    |
| Backups        | `/backups`  | Recovery coverage, workspace and Termux archive/staging restore. |

Legacy `/host` redirects to Packages; `/projects/backups` redirects to Backups.

### Security and platform

- `/security`: owner account and access controls.
- `/security/network`: private gateway and interfaces, with guarded LAN access settings.
- `/settings/platform`: contextual platform screen for Git checkout, GitHub account and Termux:Boot observation.
- The theme selector lives in the header only. The old global Settings routes are not registered or redirected.

Global shell: sidebar/logo, command search and existing appearance controls. `/`, `/termux`, `/system` redirect to Dashboard; other unregistered paths use not-found.

## Remaining consolidation recommendations

None active. Preserve the accepted navigation and shared UI. The older 3 December audit and consolidation recommendations are [historical Git evidence](https://github.com/MichalMatu/PocketHost/blob/2c3b63025dcc6e8c2b295e258dbf166ad913efcc/docs/NAVIGATION_MAP.md), not instructions to reopen UX.

## Services responsibility consolidation — current owner feedback

Historical consolidation evidence is preserved at the link above. Current scoped ST-03 regression is recorded in [handoff](HANDOFF_NEXT_CHAT.md); final browser and owner acceptance remain pending. No new service operation, UI change or deployment was performed by updating this map.
