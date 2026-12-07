/** Fixed aliases for a single verified owned project, never caller-supplied URLs. */
export const detailRoutes = Object.freeze({
  siteoverview: ['sites', 'overview', 'Overview'],
  sitefiles: ['sites', 'files', 'Files'],
  sitedeployments: ['sites', 'deployments', 'Deployments'],
  sitetraffic: ['sites', 'traffic', 'Traffic'],
  sitepublic: ['sites', 'public-access', 'Public access'],
  sitelogs: ['sites', 'logs', 'Logs'],
  sitesettings: ['sites', 'settings', 'Settings'],
  nodeoverview: ['projects', 'overview', 'Overview'],
  nodesource: ['projects', 'source', 'Source'],
  nodebuild: ['projects', 'build', 'Dependencies & build'],
  nodedeployments: ['projects', 'deployments', 'Deployments'],
  nodetraffic: ['projects', 'traffic', 'Traffic'],
  nodelogs: ['projects', 'logs', 'Logs'],
  nodedata: ['projects', 'data', 'Data'],
  nodepublic: ['projects', 'public-access', 'Public access'],
  nodesettings: ['projects', 'settings', 'Settings'],
});

export function resolveDetailRoute(alias, catalog) {
  if (!Object.hasOwn(detailRoutes, alias) || !catalog || typeof catalog !== 'object') return null;
  const [kind, query, tab] = detailRoutes[alias];
  const entries = kind === 'sites' ? catalog.sites : catalog.projects;
  // No arbitrary selection or fallback if inventory is empty, ambiguous or malformed.
  if (!Array.isArray(entries) || entries.length !== 1) return null;
  const id = entries[0]?.id;
  const valid = kind === 'sites' ? /^site-[a-f0-9]{32}$/ : /^node-[a-f0-9]{32}$/;
  if (typeof id !== 'string' || !valid.test(id)) return null;
  return {
    path: '/' + kind + '/' + id,
    search: '?tab=' + query,
    title: kind === 'sites' ? 'Website details' : 'Application details',
    tab,
  };
}

/** Only navigate between distinct fixed tabs of the same resolved project. */
export function canNavigateDetailTab(previous, next) {
  if (!previous || !next || previous.path !== next.path || previous.search === next.search)
    return false;
  return [previous, next].every((route) =>
    Object.values(detailRoutes).some(
      ([kind, query, tab]) =>
        (kind === 'sites'
          ? /^\/sites\/site-[a-f0-9]{32}$/
          : /^\/projects\/node-[a-f0-9]{32}$/
        ).test(route.path) &&
        route.search === '?tab=' + query &&
        route.tab === tab,
    ),
  );
}
