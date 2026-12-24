import {
  approvedNetworkAccessMove,
  protectedNavEdits,
  protectedNavAppend,
  approvedProtectedNavConsumer,
  hasNewProtectedNavSignal,
} from './protected-navigation-ux-lock.mjs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uxSourceSignals } from './ux-lock-source-signals.mjs';
import { approvedNodeSourceIntake, exactSourceError } from './ux-lock-exact-source.mjs';
import { checkTargetContentDisclosures } from './ux-lock-disclosures.mjs';
import { createImmutableUxReader } from './ux-lock-git-reader.mjs';
import { approvedPythonRegistration } from './ux-lock-python-registration.mjs';
import { capacityContractPaths, approvedCapacityContract } from './ux-lock-hosting-capacity.mjs';
export { contentDisclosureViolations } from './ux-lock-disclosures.mjs';
export { uxSourceSignals } from './ux-lock-source-signals.mjs';

// The accepted UX closeout. Never advance this implicitly to the last commit.
export const UX_BASELINE = '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7';
const sha = /^[0-9a-f]{40}$/;
const feature = /^apps\/admin\/src\/app\/.+\.(?:ts|tsx|js|jsx)$/;
const plugin = /^apps\/admin\/plugins\/.+\.ts$/;
// Owner-approved narrow system dialog and S8C latency exceptions, 5 December 2026.
// Status is relative to the unchanged accepted baseline.
const approvedSharedPaths = new Map([
  [approvedNodeSourceIntake, 'M'],
  ['apps/admin/src/components/action-confirmation.tsx', 'A'],
  ['apps/admin/src/components/public-access-panel.tsx', 'M'],
  ['apps/admin/src/components/traffic-panel.tsx', 'M'],
  ['apps/admin/src/lib/traffic-analytics.ts', 'M'],
]);

// Owner-approved 7 December Demo retirement; the immutable baseline stays fixed.
const approvedDemoRemovals = new Set([
  'apps/admin/src/app/owned-site/page.tsx',
  'apps/admin/src/lib/owned-project-schema.ts',
  'apps/admin/src/lib/owned-site-schema.ts',
]);
const approvedDemoConfigEdits = new Map([
  [
    'apps/admin/src/config/routes.tsx',
    [
      '  // PocketHost-owned test site; opt-in DEV-only actions (no external service controls)\n' +
        '  { path: "/owned-site", lazy: page(() => import("@/app/owned-site/page")) },\n',
    ],
  ],
  [
    'apps/admin/vite.config.ts',
    ['import { ownedDemoApi } from "./plugins/owned-demo-api.ts"\n', 'ownedDemoApi(), '],
  ],
]);

// Owner-approved UX-F03: exactly one Python menu entry and query-aware active state.
const approvedPythonNavigationEdits = new Map([
  [
    'apps/admin/src/config/navigation.ts',
    [
      '      { title: "Node.js applications", url: "/projects", icon: FolderOpen },\n',
      '      { title: "Node.js applications", url: "/projects", icon: FolderOpen },\n' +
        '      { title: "Python applications", url: "/projects?runtime=python", icon: FolderOpen },\n',
    ],
  ],
  [
    'apps/admin/src/components/nav-main.tsx',
    [
      '  const activePage = (url: string) => location.pathname === url ||\n',
      '  const pythonCatalog = location.pathname === "/projects" && new URLSearchParams(location.search).get("runtime") === "python"\n' +
        '  const activePage = (url: string) => url === "/projects?runtime=python" ? pythonCatalog : url === "/projects" && pythonCatalog ? false : location.pathname === url ||\n',
    ],
  ],
]);

// Owner-approved FR-04D0: exact GitHub route and menu addition, no baseline change.
function approvedGitHubRoute(source) {
  const anchor =
    '  { path: "/local-agent", lazy: page(() => import("@/app/local-agent/page")) },\n';
  if (source.split(anchor).length !== 2) return null;
  return source.replace(
    anchor,
    '  { path: "/github", lazy: page(() => import("@/app/github/page")) },\n' + anchor,
  );
}
function approvedGitHubNavigation(source) {
  const icon = 'Activity, FolderOpen, Globe2,';
  const anchor = '      ...serviceWorkspaces.filter';
  if (source.split(icon).length !== 2 || source.split(anchor).length !== 2) return null;
  return source
    .replace(icon, 'Activity, FolderOpen, GitBranch, Globe2,')
    .replace(anchor, '      { title: "GitHub", url: "/github", icon: GitBranch },\n' + anchor);
}

// Owner 13 December: central Security page, exactly one route and one menu
// item; retire only the superseded project-local token form and action.
const approvedSecurityRemovals = new Set([
  'apps/admin/src/app/projects/node-owner-panel.tsx',
  'apps/admin/src/app/projects/actions/node-owner-actions.ts',
]);
function approvedSecurityRoute(source) {
  if (!source) return null;
  const anchor =
    '  { path: "/local-agent", lazy: page(() => import("@/app/local-agent/page")) },\n';
  if (source.split(anchor).length !== 2) return null;
  return source.replace(
    anchor,
    anchor + '  { path: "/security", lazy: page(() => import("@/app/security/page")) },\n',
  );
}
function approvedSecurityNavigation(source) {
  if (!source) return null;
  const icon = '  Settings, Smartphone, Terminal,';
  const anchor = '      { title: "Settings", url: "/settings/platform", icon: Settings },';
  if (source.split(icon).length !== 2 || source.split(anchor).length !== 2) return null;
  return source
    .replace(icon, '  Settings, ShieldCheck, Smartphone, Terminal,')
    .replace(
      anchor,
      '      { title: "Security", url: "/security", icon: ShieldCheck },\n' + anchor,
    );
}

// Owner-approved 14 December FR-04D2 auth integration. Compare whole files
// against the immutable baseline; neither foundation gains a general exception.
function approvedPanelAuthApp(source) {
  const importAnchor = 'import { initGTM } from "@/utils/analytics"\n';
  const router = '            <RouterProvider router={router} />';
  if (source.split(importAnchor).length !== 2 || source.split(router).length !== 2) return null;
  return source
    .replace(
      importAnchor,
      importAnchor + 'import { PanelAuthGate } from "@/app/security/panel-auth-gate"\n',
    )
    .replace(
      router,
      '            <PanelAuthGate><RouterProvider router={router} /></PanelAuthGate>',
    );
}

function approvedPanelAuthVite(source) {
  if (!source) return null;
  const importAnchor = 'import { defineConfig } from "vite"\n';
  const plugins = 'export default defineConfig({\n  plugins: [react(),';
  const terminal =
    '"/terminal/": { target: "http://127.0.0.1:18798", changeOrigin: true, ws: true },';
  if ([importAnchor, plugins, terminal].some((anchor) => source.split(anchor).length !== 2))
    return null;
  return source
    .replace(
      importAnchor,
      importAnchor + 'import { createPanelAuthPlugin } from "./plugins/panel-auth-api.ts"\n',
    )
    .replace(
      plugins,
      'const panelAuth = createPanelAuthPlugin()\n\nexport default defineConfig({\n  plugins: [panelAuth.plugin, react(),',
    )
    .replace(
      terminal,
      '"/terminal/": { target: "http://127.0.0.1:18798", changeOrigin: true, ws: true, bypass: panelAuth.terminalBypass },',
    );
}

// Owner-approved 14 December: move Platform to Termux, keeping the legacy URL.
// Admit only these exact replacements, not a general navigation exception.
function approvedTermuxWorkspace(source) {
  const platform = '  { label: "Platform", to: "/settings/platform" },\n';
  const backups = '  { label: "Backups", to: "/backups" },\n';
  if ([platform, backups].some((anchor) => source.split(anchor).length !== 2)) return null;
  return source.replace(platform, '').replace(backups, backups + platform);
}

function approvedSettingsLanding(source, file) {
  if (!source) return null;
  const anchor =
    file === 'apps/admin/src/config/navigation.ts'
      ? '{ title: "Settings", url: "/settings/platform", icon: Settings }'
      : '(url === "/settings/platform" && isSettingsWorkspacePath(location.pathname))';
  if (source.split(anchor).length !== 2) return null;
  return source.replace(anchor, anchor.replace('/settings/platform', '/settings/network'));
}

// Owner 15 December: move Runit and process diagnostics into Termux, retaining old URLs.
// Each change is an exact replacement over a previously admitted full file.
const diagnosticsNavigationEdits = {
  navigation: [
    ['Activity, FolderOpen, GitBranch, Globe2,', 'FolderOpen, GitBranch, Globe2,'],
    ['      { title: "Monitoring", url: "/observability", icon: Activity },\n', ''],
    [
      '{ title: "Services", url: "/services/runit", icon: ListTree }',
      '{ title: "Services", url: "/services/cloudflare", icon: ListTree }',
    ],
  ],
  workspace: [
    [
      '  { label: "Platform", to: "/settings/platform" },\n',
      '  { label: "Platform", to: "/settings/platform" },\n  { label: "Diagnostics", to: "/termux/diagnostics" },\n',
    ],
    [
      'return termuxWorkspaceItems.some(item => item.to === path)',
      'return path === "/termux/diagnostics/processes" || termuxWorkspaceItems.some(item => item.to === path)',
    ],
  ],
  routes: [
    [
      '  { path: "/observability", lazy: page(() => import("@/app/observability/page")) },',
      '  { path: "/observability", element: <Navigate to="/termux/diagnostics/processes" replace /> },\n  { path: "/termux/diagnostics/processes", lazy: page(() => import("@/app/observability/page")) },',
    ],
    [
      '  { path: "/services/runit", lazy: page(() => import("@/app/services/runit-page")) },',
      '  { path: "/services/runit", element: <Navigate to="/termux/diagnostics" replace /> },\n  { path: "/termux/diagnostics", lazy: page(() => import("@/app/services/runit-page")) },',
    ],
    [
      '{ path: "/services/health", element: <Navigate to="/services/runit" replace /> }',
      '{ path: "/services/health", element: <Navigate to="/termux/diagnostics" replace /> }',
    ],
  ],
  active: [
    [
      '(url === "/services/runit" && diagnosticServices.some(item => item.url === location.pathname))',
      '(url === "/services/cloudflare" && diagnosticServices.some(item => item.url === location.pathname))',
    ],
  ],
};
function approvedDiagnosticsNavigation(source, kind) {
  if (!source) return null;
  for (const [anchor, replacement] of diagnosticsNavigationEdits[kind]) {
    if (source.split(anchor).length !== 2) return null;
    source = source.replace(anchor, replacement);
  }
  return source;
}

// Owner requested the Network access move into Security on 16 December.
// Exact network move and retirement of the duplicate appearance page.
const retiredSettingsAppearance = 'apps/admin/src/app/settings/appearance/page.tsx';
export function uxPathPolicy(file, status) {
  if (file === 'package.json' || file === 'package-lock.json' || file.startsWith('src/ui/'))
    return 'frozen dependency or shared UI';
  if (!file.startsWith('apps/admin/')) return null;
  if (file.startsWith('apps/admin/tests/') || plugin.test(file)) return null;
  if (file === retiredSettingsAppearance)
    return status === 'D' ? null : 'Superseded Appearance page may only be removed';
  if (approvedSecurityRemovals.has(file))
    return status === 'D' ? null : 'Superseded project-local Security path may only be removed';
  if (approvedDemoRemovals.has(file))
    return status === 'D' ? null : 'Demo path may only be removed';
  if (approvedDemoConfigEdits.has(file))
    return status === 'M' ? null : 'Demo registration may only be removed';
  if (
    approvedPythonNavigationEdits.has(file) ||
    file === 'apps/admin/src/config/management-workspaces.ts'
  )
    return status === 'M' ? null : 'Navigation may only be modified exactly';
  if (file === 'apps/admin/src/App.tsx')
    return status === 'M' ? null : 'Panel auth app integration may only be modified exactly';
  // Owner-approved 16 December: one exact shared foreground refresh guard.
  if (file === 'apps/admin/src/components/layouts/base-layout.tsx')
    return status === 'M' ? null : 'Shared refresh guard may only be modified exactly';
  if (protectedNavEdits.has(file))
    return status === 'M' ? null : 'Protected navigation consumer may only be modified exactly';
  if (approvedSharedPaths.has(file))
    return approvedSharedPaths.get(file) === status ? null : 'shared path status not approved';
  if (file === 'apps/admin/src/components/hosting-project-row.tsx')
    return status === 'M' ? null : 'Catalog row may only be modified exactly';
  if (capacityContractPaths.has(file))
    return status === 'M' ? null : 'Capacity contract may only be modified exactly';
  if (!feature.test(file)) return 'frozen admin foundation, asset or stylesheet';
  if (!['A', 'M'].includes(status)) return 'feature deletion, rename or type change';
  return null;
}

export function inspectUxChanges(changes, readBefore, readAfter) {
  const errors = [];
  for (const { file, status } of changes) {
    const reason = uxPathPolicy(file, status);
    if (reason) {
      errors.push(file + ': ' + reason);
      continue;
    }
    if (
      file === retiredSettingsAppearance ||
      approvedDemoRemovals.has(file) ||
      approvedSecurityRemovals.has(file)
    )
      continue;
    if (capacityContractPaths.has(file)) {
      if (readAfter(file) !== approvedCapacityContract(file, readBefore(file)))
        errors.push(file + ': unrelated change outside the approved installed capacity contract');
      continue;
    }
    // UX-05: only the catalog accessory and centered chevron; other edits need review.
    const exactError = exactSourceError(file, status, readBefore, readAfter);
    if (exactError) {
      errors.push(exactError);
      continue;
    }
    if (file === 'apps/admin/src/components/layouts/base-layout.tsx') {
      const before = readBefore(file);
      const anchor = '        refreshDisabled={refreshDisabled}\n';
      const expected = before.replace(
        anchor,
        '        refreshDisabled={Boolean(refreshDisabled || refreshPending || pendingReads)}\n',
      );
      if (before.split(anchor).length !== 2 || readAfter(file) !== expected)
        errors.push(file + ': unrelated change outside the approved foreground refresh guard');
      continue;
    }
    if (file === 'apps/admin/src/App.tsx') {
      const expected = approvedPanelAuthApp(readBefore(file));
      if (!expected || readAfter(file) !== expected)
        errors.push(file + ': unrelated change outside the approved panel auth integration');
      continue;
    }
    if (approvedDemoConfigEdits.has(file)) {
      let expected = readBefore(file);
      for (const fragment of approvedDemoConfigEdits.get(file)) {
        if (expected.split(fragment).length !== 2) {
          errors.push(file + ': Demo registration not uniquely present in accepted baseline');
          break;
        }
        expected = expected.replace(fragment, '');
      }
      const actual = readAfter(file);
      const pythonRegistration =
        file === 'apps/admin/vite.config.ts' ? approvedPythonRegistration(expected) : null;
      const githubRoute =
        file === 'apps/admin/src/config/routes.tsx' ? approvedGitHubRoute(expected) : null;
      const securityRoute = approvedSecurityRoute(githubRoute);
      const diagnosticsRoute = approvedDiagnosticsNavigation(securityRoute, 'routes');
      // Owner-approved HLC-01 visual closeout: exact two route additions only.
      const backupsRoute =
        '  { path: "/backups", lazy: page(() => import("@/app/termux/backups-page")) },\n';
      const splitBackupsRoute =
        diagnosticsRoute?.split(backupsRoute).length === 2
          ? diagnosticsRoute.replace(
              backupsRoute,
              '  { path: "/archives", lazy: page(() => import("@/app/termux/backups-page")) },\n  { path: "/project-backups", lazy: page(() => import("@/app/termux/backups-page")) },\n' +
                backupsRoute,
            )
          : null;
      const networkRoutes = approvedNetworkAccessMove(splitBackupsRoute, 'routes');
      const panelAuthVite = approvedPanelAuthVite(pythonRegistration);
      const privateTerminalVite = panelAuthVite?.replace(
        'target: "http://127.0.0.1:18798", changeOrigin: true, ws: true, bypass: panelAuth.terminalBypass',
        'target: panelAuth.terminalTarget, changeOrigin: true, ws: true, bypass: panelAuth.terminalBypass',
      );
      if (
        actual !== expected &&
        actual !== pythonRegistration &&
        actual !== githubRoute &&
        actual !== securityRoute &&
        actual !== diagnosticsRoute &&
        actual !== splitBackupsRoute &&
        actual !== networkRoutes &&
        actual !== panelAuthVite &&
        actual !== privateTerminalVite
      )
        errors.push(file + ': unrelated change outside the approved config edits');
      continue;
    }
    if (file === 'apps/admin/src/config/management-workspaces.ts') {
      const expected = approvedTermuxWorkspace(readBefore(file));
      const diagnostics = approvedDiagnosticsNavigation(expected, 'workspace');
      // Owner 15 December: flatten Runit/Processes into the same Termux bar.
      // Keep exactly the two existing route URLs; no general navigation exemption.
      const flat =
        diagnostics &&
        diagnostics.split('  { label: "Diagnostics", to: "/termux/diagnostics" },\n').length ===
          2 &&
        diagnostics.split(
          'return path === "/termux/diagnostics/processes" || termuxWorkspaceItems.some(item => item.to === path)',
        ).length === 2
          ? diagnostics
              .replace(
                '  { label: "Diagnostics", to: "/termux/diagnostics" },\n',
                '  { label: "Runit", to: "/termux/diagnostics" },\n  { label: "Processes", to: "/termux/diagnostics/processes" },\n',
              )
              .replace(
                'return path === "/termux/diagnostics/processes" || termuxWorkspaceItems.some(item => item.to === path)',
                'return termuxWorkspaceItems.some(item => item.to === path)',
              )
          : null;
      const backupsTab = '  { label: "Backups", to: "/backups" },\n';
      const splitBackups =
        flat?.split(backupsTab).length === 2
          ? flat.replace(
              backupsTab,
              '  { label: "Archives", to: "/archives" },\n  { label: "Project backups", to: "/project-backups" },\n  { label: "System backups", to: "/backups" },\n',
            )
          : null;
      if (
        !expected ||
        (readAfter(file) !== expected &&
          readAfter(file) !== diagnostics &&
          readAfter(file) !== flat &&
          readAfter(file) !== splitBackups &&
          readAfter(file) !== approvedNetworkAccessMove(splitBackups, 'workspace'))
      )
        errors.push(file + ': unrelated change outside the approved Termux workspace move');
      continue;
    }
    if (protectedNavEdits.has(file)) {
      const before = readBefore(file);
      const actual = readAfter(file);
      // Owner-approved UX-01: drop only the duplicate Dashboard menu group.
      // Keep the accepted header link, canonical route and command search unchanged.
      const dashboardSidebarAnchor = '{navGroups.map(group => <NavMain';
      const sidebarWithoutDashboard =
        file === 'apps/admin/src/components/app-sidebar.tsx' &&
        before.includes('to="/dashboard" aria-label="PocketHost Dashboard"') &&
        before.split(dashboardSidebarAnchor).length === 2
          ? before.replace(
              dashboardSidebarAnchor,
              '{navGroups.filter(group => group.items.length !== 1 || group.items[0]?.url !== "/dashboard").map(group => <NavMain',
            )
          : null;
      if (
        (actual !== approvedProtectedNavConsumer(before, file) &&
          actual !== sidebarWithoutDashboard) ||
        hasNewProtectedNavSignal(file, before, actual)
      )
        errors.push(file + ': unrelated change outside the protected navigation consumer');
      continue;
    }
    if (approvedPythonNavigationEdits.has(file)) {
      const [anchor, replacement] = approvedPythonNavigationEdits.get(file);
      const before = readBefore(file);
      const expected = before.replace(anchor, replacement);
      const githubNavigation =
        file === 'apps/admin/src/config/navigation.ts' ? approvedGitHubNavigation(expected) : null;
      const actual = readAfter(file);
      const securityNavigation = approvedSecurityNavigation(githubNavigation);
      const settingsLanding = approvedSettingsLanding(
        file === 'apps/admin/src/config/navigation.ts' ? securityNavigation : expected,
        file,
      );
      const diagnostics = approvedDiagnosticsNavigation(
        settingsLanding,
        file.endsWith('navigation.ts') ? 'navigation' : 'active',
      );
      const network = approvedNetworkAccessMove(
        diagnostics,
        file.endsWith('navigation.ts') ? 'navigation' : 'active',
      );
      const protectedNavigation =
        file === 'apps/admin/src/config/navigation.ts' &&
        network &&
        actual === network + protectedNavAppend &&
        !hasNewProtectedNavSignal(file, network, actual);
      if (
        before.split(anchor).length !== 2 ||
        (!protectedNavigation &&
          actual !== expected &&
          actual !== githubNavigation &&
          actual !== securityNavigation &&
          actual !== settingsLanding &&
          actual !== diagnostics &&
          actual !== network)
      )
        errors.push(file + ': unrelated change outside the approved navigation edits');
      continue;
    }
    if (plugin.test(file)) {
      if (status === 'D') continue;
      const previous = status === 'A' ? '' : readBefore(file);
      const next = readAfter(file);
      // Backend plugins may add API middleware, not frontend transformation hooks.
      const hooks = /\b(?:transformIndexHtml|handleHotUpdate|hotUpdate)\b/g;
      if ([...next.matchAll(hooks)].length > [...previous.matchAll(hooks)].length)
        errors.push(file + ': new Vite frontend transformation hook');
      continue;
    }
    if (!feature.test(file) && !approvedSharedPaths.has(file)) continue;
    const before = status === 'A' ? new Map() : uxSourceSignals(file, readBefore(file));
    const after = uxSourceSignals(file, readAfter(file));
    for (const [signal, count] of after) {
      if (count > (before.get(signal) ?? 0)) errors.push(file + ': ' + signal.slice(0, 180));
    }
  }
  return errors;
}

function git(root, args) {
  const out = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (out.error || out.status !== 0) throw Error('UX-LOCK Git read failed: ' + args[0]);
  return out.stdout;
}

// The owner-approved v1 root is a new fixed accepted baseline, not a moving HEAD.
const v1BaselinePath = 'scripts/quality/ux-lock-v1-baseline.json';
const v1ProtectedTreeSha256 = 'bc83fe512b8eaa9395fa913c604de0cc1e5610f2178075020cf177931fbf1afb';
const v1Source = 'd83c54f95ad98048f3bc631b6df113b2f5971ce8';
export function resolveUxLockBaseline(root, target) {
  try {
    git(root, ['merge-base', '--is-ancestor', UX_BASELINE, target]);
    return { baseline: UX_BASELINE, v1: false };
  } catch {
    // A standalone v1 repository deliberately has no old Git history.
  }
  const roots = git(root, ['rev-list', '--max-parents=0', target]).trim().split(/\s+/);
  if (roots.length !== 1 || !sha.test(roots[0])) throw Error('UX-LOCK requires one exact v1 root');
  const baseline = roots[0];
  const raw = git(root, ['cat-file', '-p', baseline]).split('\n\n', 1)[0];
  if (/^parent /m.test(raw)) throw Error('UX-LOCK v1 root is shallow or not parentless');
  const expected = JSON.stringify({ schema: 1, kind: 'pockethost-v1-root', sourceCommit: v1Source, protectedTreeSha256: v1ProtectedTreeSha256 }) + '\n';
  if (git(root, ['show', baseline + ':' + v1BaselinePath]) !== expected ||
      git(root, ['show', target + ':' + v1BaselinePath]) !== expected)
    throw Error('UX-LOCK v1 baseline marker changed');
  const inventory = git(root, ['ls-tree', '-r', '-z', baseline, '--', 'apps/admin', 'src/ui', 'package.json', 'package-lock.json']);
  if (createHash('sha256').update(inventory).digest('hex') !== v1ProtectedTreeSha256)
    throw Error('UX-LOCK v1 accepted tree identity mismatch');
  git(root, ['merge-base', '--is-ancestor', baseline, target]);
  return { baseline, v1: true };
}

// Historic exact exceptions are not reusable on top of the accepted v1 tree.
// Keep the original protected paths and source-signal rules, without grandfathering new edits.
export function inspectV1UxChanges(changes, readBefore, readAfter) {
  const errors = [];
  for (const { file, status } of changes) {
    const formerlyExact = approvedSharedPaths.has(file) || approvedDemoRemovals.has(file) ||
      approvedSecurityRemovals.has(file) || approvedDemoConfigEdits.has(file) ||
      approvedPythonNavigationEdits.has(file) || capacityContractPaths.has(file) ||
      protectedNavEdits.has(file) || file === retiredSettingsAppearance ||
      file === 'apps/admin/src/components/hosting-project-row.tsx' ||
      file === 'apps/admin/src/components/layouts/base-layout.tsx' ||
      file === 'apps/admin/src/config/management-workspaces.ts' || file === 'apps/admin/src/App.tsx';
    const reason = formerlyExact ? 'v1 frozen historically admitted path' : uxPathPolicy(file, status);
    if (reason) { errors.push(file + ': ' + reason); continue; }
    if (plugin.test(file)) {
      if (status === 'D') continue;
      const previous = status === 'A' ? '' : readBefore(file);
      const next = readAfter(file);
      const hooks = /\b(?:transformIndexHtml|handleHotUpdate|hotUpdate)\b/g;
      if ([...next.matchAll(hooks)].length > [...previous.matchAll(hooks)].length)
        errors.push(file + ': new Vite frontend transformation hook');
      continue;
    }
    if (!feature.test(file)) continue;
    const before = status === 'A' ? new Map() : uxSourceSignals(file, readBefore(file));
    const after = uxSourceSignals(file, readAfter(file));
    for (const [signal, count] of after)
      if (count > (before.get(signal) ?? 0)) errors.push(file + ': ' + signal.slice(0, 180));
  }
  return errors;
}

export function assertUxLock(root, target) {
  if (!sha.test(target ?? '')) throw Error('UX-LOCK requires an exact target SHA');
  const { baseline, v1 } = resolveUxLockBaseline(root, target);
  const fields = git(root, [
    'diff',
    '--name-status',
    '--no-renames',
    '-z',
    baseline,
    target,
    '--',
    'apps/admin',
    'src/ui',
    'package.json',
    'package-lock.json',
  ]).split('\0');
  if (fields.pop() !== '' || fields.length % 2 !== 0)
    throw Error('UX-LOCK invalid Git change inventory');
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) {
    const [status, file] = fields.slice(i, i + 2);
    if (!/^[ACDMRTUXB]$/.test(status) || !file) throw Error('UX-LOCK unknown Git change');
    changes.push({ status, file });
  }
  const reader = createImmutableUxReader(root, git);
  const source = changes.filter(
    ({ file }) => /^apps\/admin\/(?:src\/|plugins\/)/.test(file) && /\.[jt]sx?$/.test(file),
  );
  reader.prefetch(
    baseline,
    source.filter(({ status }) => status !== 'A').map(({ file }) => file),
  );
  reader.prefetch(
    target,
    source.filter(({ status }) => status !== 'D').map(({ file }) => file),
  );
  const errors = (v1 ? inspectV1UxChanges : inspectUxChanges)(
    changes,
    (file) => reader.read(baseline, file),
    (file) => reader.readRegular(target, file),
  );
  errors.push(...checkTargetContentDisclosures(root, target, git, reader, v1 ? baseline : undefined));
  if (errors.length) throw Error('UX-LOCK HOLD: ' + errors.slice(0, 12).join('; '));
  return { status: 'PASS', baseline, target, checkedPaths: changes.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const target = process.argv[2] ?? git(root, ['rev-parse', 'HEAD']).trim();
    console.log(JSON.stringify(assertUxLock(root, target)));
  } catch (error) {
    console.error(String(error.message));
    process.exitCode = 2;
  }
}
