import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import { readSnapshotServices, readStorageSnapshot } from './host-snapshot.ts';
import { hasRemotePanelOwnerSession } from './panel-auth-http.ts';

export function remoteOverviewSummary(
  storage: { totalMiB: number; availableMiB: number } | null,
  inventory: readonly { state: 'running' | 'stopped' | 'unknown' }[] | null,
) {
  return {
    storage: storage ? { totalMiB: storage.totalMiB, availableMiB: storage.availableMiB } : null,
    services: inventory
      ? {
          total: inventory.length,
          running: inventory.filter((item) => item.state === 'running').length,
          stopped: inventory.filter((item) => item.state === 'stopped').length,
          unknown: inventory.filter((item) => item.state === 'unknown').length,
        }
      : null,
  };
}

/** Explicit remote capability. No LAN headers, service commands or raw host snapshot. */
export function serveRemotePanelOverview(request: IncomingMessage, response: ServerResponse) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  const reply = (code: number, body: unknown) =>
    response.writeHead(code).end(request.method === 'HEAD' ? undefined : JSON.stringify(body));
  if (
    request.url !== '/api/v1/remote-panel/overview' ||
    !['GET', 'HEAD'].includes(request.method ?? '')
  ) {
    reply(404, { error: 'not-found' });
    return;
  }
  if (!hasRemotePanelOwnerSession(request)) {
    reply(401, { error: 'sign-in-required' });
    return;
  }
  const memoryTotalBytes = os.totalmem();
  const memoryUsedBytes = Math.max(0, memoryTotalBytes - os.freemem());
  let inventory: ReturnType<typeof readSnapshotServices> | null = null;
  try {
    inventory = readSnapshotServices();
  } catch {
    /* Optional, keep verified memory and uptime. */
  }
  reply(200, {
    ...remoteOverviewSummary(readStorageSnapshot(), inventory),
    uptimeSeconds: Math.floor(os.uptime()),
    memoryUsedBytes,
    memoryTotalBytes,
  });
}
