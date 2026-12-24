import http from 'node:http';
import type { NamedState } from './named-publication-store.ts';
import { createPublicStaticOrigin } from './public-static-origin.mjs';
import {
  createNodeApplicationOrigin,
  createPythonApplicationOrigin,
} from './public-node-origin.mjs';
import { lookupHostedSite } from './site-fleet-proxy.mjs';

function reject(response: http.ServerResponse, status: number) {
  response.writeHead(status, { 'Cache-Control': 'no-store' });
  response.end();
}

/** Single hostname dispatcher. No fallback target, no panel routes, no
 * user-supplied port. Each request resolves the current durable publication
 * and re-attests the exact project's running release via existing origins. */
export function createNamedOriginDispatcher({
  readState,
  resolveSite = lookupHostedSite,
  resolveOwnedNode,
  resolveOwnedPython,
}: {
  readState: () => NamedState | null;
  resolveSite?: typeof lookupHostedSite;
  resolveOwnedNode: (id: string) => Promise<{ projectId: string; port: number } | null>;
  resolveOwnedPython: (id: string) => Promise<{ projectId: string; port: number } | null>;
}) {
  const handlers = new Map<string, http.Server>();
  const server = http.createServer((request, response) => {
    try {
      const hostname = request.headers.host?.toLowerCase();
      const state = readState();
      const active = (state?.publications ?? []).filter(
        (item) => item.desired === 'published' && item.phase === 'published',
      );
      const item = active.find((entry) => entry.hostname === hostname);
      const keys = new Set(active.map((entry) => entry.id + ':' + entry.hostname));
      for (const key of handlers.keys()) if (!keys.has(key)) handlers.delete(key);
      if (!item) return reject(response, 404);
      const key = item.id + ':' + item.hostname;
      if (!handlers.has(key)) {
        const { kind, siteId } = item;
        let origin;
        if (kind === 'site') {
          origin = createPublicStaticOrigin({ siteId, resolveSite });
        } else if (kind === 'node' || kind === 'python') {
          const resolveOwned = kind === 'node' ? resolveOwnedNode : resolveOwnedPython;
          const createOrigin =
            kind === 'node' ? createNodeApplicationOrigin : createPythonApplicationOrigin;
          origin = createOrigin({
            publicHostname: item.hostname,
            resolveTarget: async () => {
              const target = await resolveOwned(siteId);
              return target?.projectId === siteId ? target : null;
            },
          });
        } else return reject(response, 404);
        handlers.set(key, origin);
      }
      handlers.get(key)!.emit('request', request, response);
    } catch {
      if (response.headersSent) response.destroy();
      else reject(response, 503);
    }
  });
  server.on('upgrade', (_request, socket) => socket.destroy());
  server.on('connect', (_request, socket) => socket.destroy());
  server.maxConnections = 64;
  server.requestTimeout = 30000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 2000;
  return server;
}
