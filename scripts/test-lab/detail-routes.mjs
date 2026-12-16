/** Fixed aliases for verified owned projects, never caller-supplied URLs. */
export const detailRoutes = Object.freeze({
  siteoverview: ['sites', 'overview', 'Overview'],
  sitefiles: ['sites', 'files', 'Files'],
  sitedeployments: ['sites', 'deployments', 'Deployments'],
  sitetraffic: ['sites', 'traffic', 'Traffic'],
  sitepublic: ['sites', 'public-access', 'Public access'],
  sitelogs: ['sites', 'logs', 'Logs'],
  sitebackups: ['sites', 'backups', 'Backups'],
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
  pythonoverview: ['python', 'overview', 'Overview'],
  pythonsource: ['python', 'source', 'Source'],
  pythondeployments: ['python', 'deployment', 'Deployments'],
  pythonlogs: ['python', 'logs', 'Logs'],
  pythontraffic: ['python', 'traffic', 'Traffic'],
  pythonpublic: ['python', 'public-access', 'Public access'],
  pythonbackups: ['python', 'backups', 'Backups'],
  pythonsettings: ['python', 'settings', 'Settings'],
});

export function resolveDetailRoute(alias, catalog, siteSlot = null, pythonSlot = null) {
  if (!Object.hasOwn(detailRoutes, alias) || !catalog || typeof catalog !== 'object') return null;
  const [kind, query, tab] = detailRoutes[alias];
  const entries = kind === 'sites' ? catalog.sites : catalog.projects;
  // This read-only audit is limited to the exact two owned Python projects.
  // Never accept a caller-supplied project ID, an implicit slot or a foreign entry.
  if (kind === 'python') {
    if (
      siteSlot !== null ||
      !['1/2', '2/2'].includes(pythonSlot) ||
      catalog.accessMode !== 'trusted-lan' ||
      !Array.isArray(entries) ||
      entries.length !== 2 ||
      entries.some(
        (entry) =>
          entry?.kind !== 'python' ||
          typeof entry.id !== 'string' ||
          !/^python-[a-f0-9]{32}$/.test(entry.id),
      )
    )
      return null;
    const ids = entries.map((entry) => entry.id).sort();
    if (new Set(ids).size !== 2) return null;
    const id = ids[pythonSlot === '1/2' ? 0 : 1];
    return {
      path: '/projects',
      search: '?runtime=python&project=' + id + '&tab=' + query,
      title: 'Application details',
      tab,
    };
  }
  if (pythonSlot !== null) return null;
  // Default remains single-project only. The explicit Static audit slot requires
  // a complete, bounded and unique owned inventory matching the declared count.
  const valid = kind === 'sites' ? /^site-[a-f0-9]{32}$/ : /^node-[a-f0-9]{32}$/;
  if (!Array.isArray(entries)) return null;
  let id;
  if (siteSlot !== null) {
    const match = typeof siteSlot === 'string' && /^([1-8])\/([1-8])$/.exec(siteSlot);
    if (kind !== 'sites' || !match) return null;
    const slot = Number(match[1]),
      count = Number(match[2]);
    if (slot > count || entries.length !== count) return null;
    const ids = entries.map((entry) => entry?.id);
    if (ids.some((value) => typeof value !== 'string' || !valid.test(value))) return null;
    if (new Set(ids).size !== count) return null;
    id = ids.sort()[slot - 1];
  } else {
    if (entries.length !== 1) return null;
    id = entries[0]?.id;
    if (typeof id !== 'string' || !valid.test(id)) return null;
  }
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
