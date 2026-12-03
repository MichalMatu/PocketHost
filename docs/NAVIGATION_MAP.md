---
status: active
owner: product
last_reviewed: 2026-12-03
purpose: Current navigation, screen responsibility and contextual link audit
---

# Navigation and screen map

Source audit of [navigation.ts](../apps/admin/src/config/navigation.ts), [routes.tsx](../apps/admin/src/config/routes.tsx) and their page/component implementations at source/live `6ee2acb604a9b40c9ec05bd30a36160d9aa18b00`. Updated for the 3 December Hosting consolidation; this is a code-derived map of 18 sidebar destinations in seven groups, not a fresh browser or visual acceptance result. Conditional controls require the relevant verified data, state and permissions.

## Overview

| Menu entry | Route            | Display and actions                                                                                                                                     |
| ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard  | `/dashboard`     | CPU, RAM, storage, services, battery, uptime, DNS, alerts, 1h/24h/7d charts, connectivity, transfer rates, bridge and events; refresh; link to Shizuku. |
| Monitoring | `/observability` | Process inventory, filter, sort CPU/RAM/PID, process details, telemetry sources, diagnostic events; refresh; project logs link.                         |

## Hosting

Owner-approved Hosting navigation; retain its existing scope.

| Menu entry           | Route          | Responsibility                                                                                   |
| -------------------- | -------------- | ------------------------------------------------------------------------------------------------ |
| Overview             | `/hosting`     | Cross-project runtime inventory and exact project links.                                         |
| Add project          | `/hosting/new` | Choose Static website or Node.js application; link to the existing creation form.                |
| Static websites      | `/sites`       | Owned static site catalog and direct creation action.                                            |
| Node.js applications | `/projects`    | Owned Node application catalog and direct creation; host diagnostics at `/projects/diagnostics`. |

The original creation URLs remain valid and highlight Add project. Detail
URLs highlight their catalog. The cross-project log viewer `/runtime-logs`
remains reachable through Monitoring and old links; it is no longer a menu
entry. The retired `/deployments` URL redirects to `/hosting`; project logs and deployment history remain in the selected project's tabs.
Static tabs now accept validated URL queries, including `?tab=logs` and
`?tab=deployments` (the existing Versions tab). Node uses its existing tab
queries. No lifecycle, credential or API changes in this slice.

Pre-change Test Lab receipt (live `8a098c7`): 15/15 routes/viewports
observed; no JavaScript errors, failed requests, overflow, overlapping tabs,
or unlabeled controls. The baseline gate is REVIEW, not PASS: Add website
has two small controls and the legacy Project logs viewer has one at each
viewport. Retain these as explicit existing issues until the detail/form
composition and log-view cleanup; do not accept any regression.

### Selected website

`/sites/:id` (legacy `/sites?site=:id` remains supported). Header: name, process state, port, file/byte and release counts. Global controls: start/stop/restart, rollback, HTTP verification, hosted-site link when running, error/busy/unknown-outcome feedback.

| Tab           | Display and actions                                                                   |
| ------------- | ------------------------------------------------------------------------------------- |
| Overview      | Active release, verified PID/start ticks, memory, uptime.                             |
| Files         | Edit/publish HTML, ZIP/folder upload, download active ZIP, inspect assets.            |
| Versions      | Saved immutable releases, preview, restore/prune with protection; deployment history. |
| Traffic       | On-demand 24h/7d traffic, RPS, payload, statuses, paths and charts.                   |
| Public access | Quick Tunnel state, publish/unpublish, assigned URL and copy controls.                |
| Logs          | On-demand owned runtime logs.                                                         |
| Settings      | Site ID and guarded deletion of a stopped site.                                       |

Creation navigates to the verified new site; deletion returns to the catalog. Existing detail links from Hosting, Project logs, recovery coverage and public publication resolve to the site workspace. Tabs have validated URL queries, while their existing controls and state guards remain intact.

### Selected Node application

`/projects?project=:id` selects the application on the same page as the picker, owner access and creation. Anchor links target Runtime, Source and Releases. Source includes requirements, public GitHub/local file/folder import and editors; staged release, dependency/build review, run approval and publishing remain separate verified steps. Data/SQLite and Restic backup/staging restore are additional disclosures. UX-02 should use distinct list/create/detail routes, preserve old links and reuse this workflow rather than add new hosting features.

## Services

| Menu entry     | Route             | Display and actions                                                                                                                                           |
| -------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runit services | `/services/runit` | Lifecycle, autostart, logs, source, archived workers and manual worker health/recovery in one inventory; protected and delegated services are read-only here. |

Autostart is integrated into the Runit service rows; `/services/autostart` is a compatibility redirect to `/settings/platform`. Android boot has one canonical detailed read-only observation there. The current-session chain was removed as duplicated. Services has one sidebar entry, Runit. The Services menu contains Runit, Cloudflare, SSH and MQTT only; Android boot stays in Platform. SSH profiles live at `/terminal?view=ssh`; the SSH service view retains dedicated listener controls and protected system sshd without duplicate navigation. Cloudflare's global publication card is read-only, with an owning-site link only for an active publication. Publication status and MQTT protocol observations load on entry and share the toolbar Refresh. Keep each diagnostic capability independently reachable during consolidation; do not remove a route before mapping its consumers and unique actions. The removed `/services` Overview stays retired. `/services/hosting` redirects to the canonical `/hosting`; duplicate workload inventory and Hosting subsection of Health are removed. Explicit Node readiness remains in the project Overview, static Verify HTTP in the selected website, rollback review in project Deployments. `/services/health` redirects to Runit, with a shared attested inventory, contextual health/recovery/heartbeat/HTTP checks and a manual all-worker snapshot displayed against the same rows.

## Local Agent

| Menu entry  | Route          | Display and actions                                                                                                                                                                                                                    |
| ----------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local Agent | `/local-agent` | Overview (service/intake/results/transport), Tasks & activity (counts, latency, completions), Live console (raw logs), Control (owned agent operations), Diagnostics (advanced control plane); links to SSH and private Git transport. |

## System & Tools

| Menu entry          | Route             | Display and actions                                                                                                                                 |
| ------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android & Shizuku   | `/shizuku`        | Android apps/packages, permissions, processes, services, privileged shell and diagnostics; search, sort, inspect and authorized controls.           |
| Phone Settings      | `/phone-settings` | Display brightness/mode and screen timeout through authorized companion.                                                                            |
| Packages & Software | `/packages`       | Software inventory and package manager: ecosystems, installed/available, search, metadata refresh, preview/apply operations.                        |
| File Manager        | `/files`          | Termux home/shared filesystem, quick locations, browse, import, file actions and text editor.                                                       |
| Terminal            | `/terminal`       | Owned interactive Termux terminal and saved SSH connections in mutually exclusive views.                                                            |
| Backups & Recovery  | `/backups`        | Recovery coverage linked to owned sites/projects; workspace snapshots, encrypted workspace archive, full Termux Restic archive and staging restore. |

The last four views share the TermuxCenterPage section shell; these are separate routes, not four duplicate implementations.

## Automation and Settings

| Menu entry     | Route                  | Display and actions                                                                                   |
| -------------- | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Agents & API   | `/agents`              | Local Agent / AI control API information and copyable example.                                        |
| Platform       | `/settings/platform`   | Git checkout/origin and detailed Termux:Boot observation; contextual links to Network, SSH and Runit. |
| Network access | `/settings/network`    | Gateway observation, interfaces/bind selection, enable/disable Home LAN and observed admin/demo URLs. |
| Appearance     | `/settings/appearance` | Color theme selection. Header also exposes theme customization.                                       |

Global shell: sidebar/logo to Dashboard, command search derived from navigation, sidebar toggle and appearance controls. Hosting detail routes highlight their catalog; both creation forms highlight Add project.

Other registered paths: `/`, `/termux`, `/system` redirect to Dashboard; `/owned-site` is the separately enabled owned demo workspace (not a sidebar item); catch-all is not-found.

## Remaining consolidation recommendations

- The four-entry Hosting menu supersedes the old separate creation and global Deployments entries.
- Hosting overview should be a cross-project summary/entry hub, not another full runtime manager. Link each row directly to the relevant project workspace and section.
- Global Deployments is retired; preserve legacy Project logs through Monitoring and exact project links in Hosting. Further unify log presentation and project detail composition.
- Dashboard = host trends and brief counts; Monitoring = Termux-visible process diagnostics and telemetry. `/host` redirects to Packages. Android-wide diagnostics stay in Shizuku.
- Consolidate Agents & API information into Local Agent documentation/section if confirmed redundant. Platform remains an overview linking to canonical settings. Android process diagnostics are device-wide, Monitoring is Termux-visible; label scope rather than conflate them.
- Use common page header, breadcrumb, status badges, lists, empty/error states and contextual actions in UX-03. Avoid creating a separate menu item for every tab. Preserve direct URLs/legacy links, owner checks, warning semantics and accessibility.

See [UX execution plan](UX_EXECUTION_PLAN.md) for implementation order. Visual review remains open; this map does not claim screenshots of the revised UI.

## Services responsibility consolidation — current owner feedback

**Consolidated DEV preview deployed; final QA and visual acceptance pending.** The owner reports excessive descriptions,
repeated views and overlap with Monitoring. One canonical owner for each operation;
no new backend behavior or extra global summary.

| Current view      | Actual overlap                                                                                                             | Unique capability to retain / target                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runit             | Same inventory and state badges as Autostart; worker list repeated in Health                                               | One compact service list, per-worker details/actions; create, logs, source review, archive/restore/retire.                                                                                                                           |
| Autostart         | Same RunitServiceActions inventory; runtime chain repeats Dashboard, Local Agent, SSH and MQTT; boot read repeats Platform | Autostart policy in worker details; Termux:Boot observation once in Platform (or a linked boot detail), not a second runtime list.                                                                                                   |
| Hosting workloads | Same Node/Static catalog endpoints as Hosting; Health uses same component again                                            | Hosting owns project runtime and release/readiness views; link delegated runit rows to exact owning project. Verify individual HTTP checks, rollback facts and failure semantics are available before retiring either workload view. |
| Health checks     | Core checks reread Local Agent/SSH, MQTT and Cloudflare diagnostic endpoints; repeats worker and Hosting lists             | Move manual worker health, bounded recovery review, heartbeat and owned HTTP readiness to selected worker. Keep explicit bounded probes and observed timestamps; never infer readiness from runit.                                   |
| Cloudflare        | Publication state also shown in per-site Public access                                                                     | Hosting owns publish/unpublish; connector/config/sanitized logs remain a specific service detail; global publication view at most a link to owning site.                                                                             |
| SSH               | Dedicated service operations and saved SSH connections coexist with Terminal and Platform links                            | Keep dedicated SSH service management separate from the protected other sshd. Place connection profiles and interactive SSH in Terminal context without combining ownership or auto-opening sessions.                                |
| MQTT              | Protocol check duplicated in core health; process data overlaps Runit and Monitoring                                       | Service detail owns broker protocol check, config and sanitized logs; no lifecycle actions on protected service.                                                                                                                     |
| Monitoring        | Process observations, telemetry health and events; not a service registry                                                  | Preserve process/PID/RAM/CPU observation and scope/unknown states. No service mutations, duplicate inventories or inferred process-to-service mapping.                                                                               |
| Platform          | LAN, SSH and Boot summary repeat canonical settings and service pages                                                      | Git checkout and boot observation; link to Network and SSH. No second runtime status board.                                                                                                                                          |

Target navigation: a single **Runit services** entry for owned workers and
discovered/protected services, with contextual diagnostic details for Cloudflare,
SSH and MQTT. No resurrected Services Overview. Exact final route structure
must follow existing ownership and links; do not claim every discovered service
is controllable. Keep protected and delegated service identity visible,
distinguish desired policy, observed liveness, heartbeat and manual readiness.

Migration sequence, FAST DEV per coherent section:

1. Implemented in source: consolidate Runit lifecycle and autostart in one inventory. Compact status
   and contextual details; preserve all action guards, ownership warnings and
   the source/archived workflows.
2. Implemented in source: embed worker-specific health/recovery in the selected worker context. Share
   inventory rather than creating duplicate live reads; explicit manual checks
   and recovery confirmation unchanged. Boot observation has moved to Platform in source.
3. Implemented in source: verified existing per-project readiness, exact runtime identity checks and rollback review; retired duplicate Hosting workloads and Hosting portion of Health. Removed the redundant core-service check card; canonical Local Agent, SSH, Cloudflare and MQTT pages preserve their own observations. MQTT reads its protocol status on entry and toolbar Refresh, retaining validated reason and timestamp. No changes to the accepted Hosting layout.
4. Implemented in source: contextualize protected diagnostic pages, Terminal profiles and publication
   links. Remove redundant sidebar entries only once destination coverage and
   all inbound links/tests/lab aliases are accounted for.
5. Implemented in source: clean redundant generic explanatory prose; retain actionable errors,
   permissions, unknown/stale states and explicit operation consequences.
   Confirm no unplanned probes, writes, expanded privilege or lost
   capability. Final full QA/build and owner acceptance remain open.

Audit scope: source inspection and guarded DEV refresh receipts, not browser screenshots or functional QA. All consolidation previews PASS at `6ee2acb`; final source QA/build and visual acceptance remain open. No backend service operations changed.
