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

function auditSlot(value) {
  const match = typeof value === 'string' && /^([1-8])\/([1-8])$/.exec(value);
  if (!match || Number(match[1]) > Number(match[2])) return null;
  return { slot: Number(match[1]), count: Number(match[2]) };
}

export function validateDetailSelection(pages, { siteSlot, pythonSlot, nodeSlot, detailSpa }) {
  const only = (kind) => pages.every((alias) => detailRoutes[alias]?.[0] === kind);
  if (siteSlot !== null && (!auditSlot(siteSlot) || !only('sites')))
    throw Error('Static audit slot requires only fixed Static detail routes');
  if (nodeSlot !== null && (!auditSlot(nodeSlot) || !only('projects')))
    throw Error('Node audit slot requires only fixed Node detail routes');
  const pythonDetails = pages.some((alias) => detailRoutes[alias]?.[0] === 'python');
  if (
    (pythonDetails || pythonSlot !== null) &&
    (!auditSlot(pythonSlot) ||
      !only('python') ||
      detailSpa ||
      siteSlot !== null ||
      nodeSlot !== null)
  )
    throw Error('Python audit requires one explicit slot and fixed document detail routes');
  if (siteSlot !== null && nodeSlot !== null) throw Error('Mixed audit slots are not allowed');
}

export function resolveDetailRoute(
  alias,
  catalog,
  siteSlot = null,
  pythonSlot = null,
  nodeSlot = null,
) {
  if (!Object.hasOwn(detailRoutes, alias) || !catalog || typeof catalog !== 'object') return null;
  const [kind, query, tab] = detailRoutes[alias];
  const entries = kind === 'sites' ? catalog.sites : catalog.projects;
  if (!Array.isArray(entries)) return null;
  if (
    (siteSlot !== null && kind !== 'sites') ||
    (nodeSlot !== null && kind !== 'projects') ||
    (pythonSlot !== null && kind !== 'python')
  )
    return null;
  // A Python detail requires the existing trusted-LAN contract and explicit exact slot.
  if (
    kind === 'python' &&
    (pythonSlot === null ||
      catalog.accessMode !== 'trusted-lan' ||
      entries.some((entry) => entry?.kind !== 'python'))
  )
    return null;
  const value = kind === 'sites' ? siteSlot : kind === 'projects' ? nodeSlot : pythonSlot;
  const valid =
    kind === 'sites'
      ? /^site-[a-f0-9]{32}$/
      : kind === 'projects'
        ? /^node-[a-f0-9]{32}$/
        : /^python-[a-f0-9]{32}$/;
  let id;
  if (value !== null) {
    const selection = auditSlot(value);
    if (!selection || entries.length !== selection.count) return null;
    const ids = entries.map((entry) => entry?.id);
    if (ids.some((item) => typeof item !== 'string' || !valid.test(item))) return null;
    if (new Set(ids).size !== selection.count) return null;
    id = ids.sort()[selection.slot - 1];
  } else {
    if (entries.length !== 1) return null;
    id = entries[0]?.id;
    if (typeof id !== 'string' || !valid.test(id)) return null;
  }
  return {
    path: kind === 'python' ? '/projects' : '/' + kind + '/' + id,
    search: kind === 'python' ? '?runtime=python&project=' + id + '&tab=' + query : '?tab=' + query,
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
