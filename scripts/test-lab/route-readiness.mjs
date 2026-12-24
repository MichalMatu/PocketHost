/** Exact headings for routes whose identity must be verified after SPA navigation. */
export const routeTitles = Object.freeze({
  dashboard: 'Dashboard',
  github: 'GitHub',
  monitoring: 'Termux process diagnostics',
  runit: 'Runit services',
  sites: 'Static websites',
  logs: 'Project logs',
  projectbackups: 'Project backups',
  archives: 'Archives',
  backups: 'System backups',
  nodediagnostics: 'Node hosting diagnostics',
  projects: 'Node.js applications',
  addproject: 'Add project',
  addwebsite: 'Add website',
  addapplication: 'Add Node.js application',
  pythonprojects: 'Python applications',
  addpython: 'Add Python application',
});

/** Fixed route identity, including the canonical Android workspace tab. */
export function fixedRouteExpectation(alias, path) {
  if (alias === 'phone')
    return {
      path: '/shizuku',
      search: '?tab=phone-settings',
      title: 'Android & Shizuku',
      androidSection: 'phone-settings',
    };
  if (alias === 'agents')
    return {
      path: '/local-agent',
      search: '?tab=api',
      title: 'Local Agent',
      agentSection: 'api',
    };
  if (alias === 'github') return { path: '/github', search: '', title: 'GitHub' };
  if (alias === 'addgithub')
    return { path: '/hosting/new', search: '?source=github', title: 'Import from GitHub' };
  if (alias === 'pythonprojects' || alias === 'addpython')
    return {
      path: alias === 'pythonprojects' ? '/projects' : '/projects/new',
      search: '?runtime=python',
      title: routeTitles[alias],
    };
  return { path, title: routeTitles[alias] ?? null };
}

/** Browser-evaluable route readiness check; never reads input values or response bodies. */
export function isRouteReady(expected, context = {}) {
  const doc = context.doc ?? globalThis.document;
  const win = context.win ?? globalThis.window;
  if (!expected || typeof expected.path !== 'string' || !expected.path.startsWith('/'))
    return false;

  // Vite can be served under a basename: accept a complete path-segment suffix.
  const pathname = win.location?.pathname;
  if (
    typeof pathname !== 'string' ||
    (pathname !== expected.path && !pathname.endsWith(expected.path))
  )
    return false;

  if (expected.search !== undefined && win.location.search !== expected.search) return false;

  // React Router keeps the previous page visible during lazy loading.
  if (doc.querySelector('[role="progressbar"][aria-label="Loading page"]')) return false;
  if (!doc.querySelector('[data-slot="sidebar-wrapper"]')) return false;
  if ((doc.querySelector('#root')?.textContent?.trim().length ?? 0) <= 20) return false;
  if (expected.title && doc.querySelector('h1')?.textContent?.trim() !== expected.title)
    return false;
  if (expected.androidSection) {
    if (win.location.search !== expected.search) return false;
    const id = 'android-tab-' + expected.androidSection;
    const tab = doc.getElementById(id);
    const panel = doc.getElementById('android-module-panel');
    if (
      tab?.getAttribute('aria-selected') !== 'true' ||
      tab.getAttribute('aria-controls') !== 'android-module-panel' ||
      panel?.getAttribute('aria-labelledby') !== id ||
      panel.hidden ||
      !panel.getClientRects().length
    )
      return false;
  }
  if (expected.agentSection) {
    if (win.location.search !== expected.search) return false;
    const id = 'agent-tab-' + expected.agentSection;
    const tab = doc.getElementById(id);
    const panel = doc.getElementById('agent-section-panel');
    if (
      tab?.getAttribute('aria-selected') !== 'true' ||
      tab.getAttribute('aria-controls') !== 'agent-section-panel' ||
      panel?.getAttribute('aria-labelledby') !== id ||
      panel.hidden ||
      !panel.getClientRects().length
    )
      return false;
  }
  if (expected.tab) {
    // A detail shell/title alone is not a verified selected project workspace.
    if (pathname !== expected.path || win.location.search !== expected.search) return false;
    const workspace = doc.querySelector('[data-project-workspace]');
    const tab = workspace?.querySelector('[role="tab"][aria-selected="true"]');
    if (tab?.textContent?.trim() !== expected.tab) return false;
    const panelId = tab.getAttribute('aria-controls');
    const panel = panelId ? doc.getElementById(panelId) : null;
    if (!panel || !workspace.contains(panel) || panel.hidden || !panel.getClientRects().length)
      return false;
  }
  return true;
}
