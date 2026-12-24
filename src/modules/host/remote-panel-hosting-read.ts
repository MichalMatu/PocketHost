import type { IncomingMessage } from 'node:http';
import { classifyRemoteHostingRoute } from './remote-panel-hosting-route.ts';

type ReadKind = 'node' | 'python';
type Reader = {
  list(): unknown | Promise<unknown>;
  detail(id: string): unknown | Promise<unknown>;
  runtime?(id: string): unknown | Promise<unknown>;
  plan?(id: string): unknown | Promise<unknown>;
  health?(id: string): unknown | Promise<unknown>;
  releases?(id: string): unknown | Promise<unknown>;
  create?(request: IncomingMessage): Promise<unknown>;
  lifecycle?(request: IncomingMessage, id: string, operation: 'start' | 'stop'): Promise<unknown>;
};
const readers = new Map<ReadKind, Reader | null>();
type PublicationRefusalCode =
  'node-publication-blocks-runtime' | 'python-publication-blocks-runtime';
export class RemoteHostingPublicationRefusal extends Error {
  readonly code: PublicationRefusalCode;
  constructor(code: PublicationRefusalCode) {
    super(code);
    this.code = code;
  }
}

/** One same-process owner per runtime. A conflicting registration fails closed. */
export function bindRemoteHostingReader(kind: ReadKind, reader: Reader) {
  if (readers.has(kind)) {
    if (readers.get(kind) !== reader) readers.set(kind, null);
  } else readers.set(kind, reader);
  return () => {
    if (readers.get(kind) === reader) readers.delete(kind);
  };
}

export function remoteHostingRead(method: string | undefined, target: string) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const route = classifyRemoteHostingRoute(method, target);
  if (
    !route ||
    route.operation === 'create' ||
    route.operation === 'start' ||
    route.operation === 'stop'
  )
    return null;
  const reader = readers.get(route.kind);
  if (!reader) return null;
  if (route.operation === 'owner-session')
    return async () => ({ configured: true, authorized: true, mode: 'protected' });
  if (route.operation === 'catalog')
    return async () => ({ projects: await reader.list(), accessMode: 'protected' });
  if (route.operation === 'detail' && route.projectId) {
    const id = route.projectId;
    return async () => ({ project: await reader.detail(id) });
  }
  if (
    route.projectId &&
    (route.operation === 'runtime' ||
      route.operation === 'plan' ||
      route.operation === 'health' ||
      route.operation === 'releases')
  ) {
    const id = route.projectId;
    const read = reader[route.operation];
    return read ? async () => read(id) : null;
  }
  return null;
}

type HostingMutation = (() => Promise<unknown>) & { successStatus?: 201 };

export function remoteHostingMutation(request: IncomingMessage): HostingMutation | null {
  const route = classifyRemoteHostingRoute(request.method, request.url ?? '');
  if (
    !route ||
    !('requiredIntent' in route) ||
    request.headers['x-pockethost-intent'] !== route.requiredIntent
  )
    return null;
  const reader = readers.get(route.kind);
  if (route.operation === 'create') {
    const create = reader?.create;
    return create ? Object.assign(() => create(request), { successStatus: 201 as const }) : null;
  }
  const mutate = reader?.lifecycle;
  if (!mutate) return null;
  const { projectId, operation } = route;
  return () => mutate(request, projectId, operation);
}
