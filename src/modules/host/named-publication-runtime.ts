import type { Server } from 'node:http';
import { CloudflareAccountHost } from './cloudflare-account.ts';
import { NAMED_ORIGIN_SOCKET } from './cloudflare-named-api.ts';
import { NamedPublicationHost } from './named-publication-host.ts';
import { NamedPublicationStore, type NamedKind } from './named-publication-store.ts';
import { NamedRunitConnector } from './named-runit-connector.ts';
import { createNamedOriginDispatcher } from './named-origin-dispatcher.ts';
import { listenNamedOrigin } from './named-origin-socket.ts';
import { NodeRunitHost } from './node-runit-host.ts';
import { PythonProjectRuntime } from './python-project-runtime.ts';
import { lookupHostedSite } from './site-fleet-proxy.mjs';
import { DetachedQuickTunnelRegistry } from './quick-tunnel-session.mjs';

const store = new NamedPublicationStore();

export function namedEnabled(kind: NamedKind): boolean {
  const env = process.env;
  if (env.POCKETHOST_ENABLE_OWNED_SITE_DEV !== '1') return false;
  if (kind === 'site') return env.POCKETHOST_ENABLE_USER_SITES_DEV === '1';
  if (kind === 'node')
    return (
      env.POCKETHOST_ENABLE_NODE_HOSTING_DEV === '1' &&
      env.POCKETHOST_ENABLE_NODE_RUNTIME_DEV === '1' &&
      env.POCKETHOST_ENABLE_NODE_PUBLIC_DEV === '1'
    );
  return /^[a-z][a-z0-9-]{0,62}$/.test(env.POCKETHOST_PYTHON_CONTAINER ?? '');
}

export async function namedSnapshot(kind: NamedKind, enabled: boolean) {
  const available = enabled && namedEnabled(kind);
  const state = store.read();
  if (!state) return { publications: [], enabled: available, tunnel: null };
  const host = namedPublicationHost();
  return {
    publications: await host.statuses(kind),
    enabled: available,
    tunnel: host.tunnelStatus(),
  };
}

export function hasNamedPublication(siteId: string): boolean {
  return store.read()?.publications.some((item) => item.siteId === siteId) ?? false;
}

export function namedAccountInUse(): string | null {
  const state = store.read();
  return state?.tunnel.id || state?.publications.length ? state.accountId : null;
}

let dispatcher: Server | null = null;
let starting: Promise<void> | null = null;
let singleton: NamedPublicationHost | null = null;

export function namedPublicationHost(): NamedPublicationHost {
  if (singleton) return singleton;
  const node = new NodeRunitHost();
  const container = process.env.POCKETHOST_PYTHON_CONTAINER;
  const python = container ? new PythonProjectRuntime({ container }) : null;
  const resolveNode = async (id: string) =>
    namedEnabled('node') ? node.publicationTarget(id) : null;
  const resolvePython = async (id: string) =>
    namedEnabled('python') ? (python?.applicationTarget(id) ?? null) : null;
  const resolveSite = (route: string) => (namedEnabled('site') ? lookupHostedSite(route) : null);
  const ensureDispatcher = () => {
    if (dispatcher?.listening) return Promise.resolve();
    if (starting) return starting;
    const candidate = createNamedOriginDispatcher({
      readState: () => store.read(),
      resolveSite,
      resolveOwnedNode: resolveNode,
      resolveOwnedPython: resolvePython,
    });
    starting = listenNamedOrigin(candidate, NAMED_ORIGIN_SOCKET)
      .then(() => {
        dispatcher = candidate;
      })
      .finally(() => {
        starting = null;
      });
    return starting;
  };
  singleton = new NamedPublicationHost(
    new CloudflareAccountHost(),
    store,
    new NamedRunitConnector(store.directory),
    {
      ensureDispatcher,
      ready: async (kind, id) => {
        if (!namedEnabled(kind)) return false;
        if (kind === 'site') return !!resolveSite('/h2/' + id + '/');
        const target = await (kind === 'node' ? resolveNode(id) : resolvePython(id));
        return target?.projectId === id;
      },
      quickActive: async (kind, id) => {
        const registry = new DetachedQuickTunnelRegistry({
          kind,
          ...(container === undefined ? {} : { container }),
        });
        return !['stopped', 'failed'].includes((await registry.status(id)).state);
      },
    },
  );
  return singleton;
}

/** Only rebind the local origin for existing durable publications; the
 * connector's existing runit autostart owns its lifecycle. No remote writes. */
export async function restoreNamedOrigin(): Promise<void> {
  const state = store.read();
  if (
    !state?.publications.some((item) => item.desired === 'published' && item.phase === 'published')
  )
    return;
  namedPublicationHost();
  // Same dispatcher factory as the explicit publish path.
  await singleton!.restoreOrigin();
}

export function closeNamedOrigin(): void {
  dispatcher?.close();
  dispatcher = null;
}
