type Kind = 'node' | 'python';
type ReadName = 'catalog' | 'owner-session' | 'detail' | 'runtime' | 'plan' | 'health' | 'releases';
type MutationName = 'start' | 'stop';
export type RemoteHostingRoute =
  | { kind: Kind; operation: ReadName; projectId?: string }
  | { kind: Kind; operation: 'create'; requiredIntent: string }
  | { kind: Kind; operation: MutationName; projectId: string; requiredIntent: string };

const route =
  /^\/api\/v1\/(node|python)-projects(?:\/(owner-session|(?:node|python)-[a-f0-9]{32})(?:\/(runtime|plan|health|releases|start|stop))?)?$/;

/** Method and resource classification only. The caller must enforce both remote owner gates,
 * the mutation intent and the existing owned runtime checks before dispatch. */
export function classifyRemoteHostingRoute(
  method: string | undefined,
  target: string,
): RemoteHostingRoute | null {
  // Only the two exact native creation URLs are eligible; no normalization.
  if (method === 'POST' && target === '/api/v1/node-projects/')
    return { kind: 'node', operation: 'create', requiredIntent: 'owned-node-project' };
  if (method === 'POST' && target === '/api/v1/python-projects/')
    return { kind: 'python', operation: 'create', requiredIntent: 'owned-python-project' };
  // The existing Python catalog client calls its root with one trailing slash.
  // Keep the alias read-only and exact; never normalize detail or mutation paths.
  const path =
    (method === 'GET' || method === 'HEAD') && target === '/api/v1/python-projects/'
      ? '/api/v1/python-projects'
      : target;
  const match = route.exec(path);
  if (!match || match[0] !== path) return null;
  const kind = match[1] as Kind;
  const resource = match[2];
  const operation = match[3];
  if (resource && resource !== 'owner-session' && !resource.startsWith(kind + '-')) return null;
  if (method === 'GET' || method === 'HEAD') {
    if (!resource) return { kind, operation: 'catalog' };
    if (resource === 'owner-session')
      return operation ? null : { kind, operation: 'owner-session' };
    if (!operation) return { kind, operation: 'detail', projectId: resource };
    if (
      operation === 'health' ||
      operation === 'releases' ||
      (kind === 'node' && (operation === 'runtime' || operation === 'plan'))
    )
      return { kind, operation, projectId: resource };
    return null;
  }
  if (
    method === 'POST' &&
    resource &&
    resource !== 'owner-session' &&
    (operation === 'start' || operation === 'stop')
  )
    return { kind, operation, projectId: resource, requiredIntent: 'owned-' + kind + '-project' };
  return null;
}
