import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QuickTunnelRegistry } from './quick-tunnel-session.mjs';
import { publicationControl, serveQuickTunnelRegistry } from './quick-tunnel-control.mjs';

// The worker owns both loopback origins and the existing direct cloudflared
// children. A panel restart only disconnects its client; no child is signalled.
export async function startPublicationWorker(registry, control) {
  if (!control) throw new Error('Missing publication control');
  return serveQuickTunnelRegistry(registry, control);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const registry = new QuickTunnelRegistry();
  const server = await startPublicationWorker(registry, publicationControl());
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    server.close();
    await Promise.allSettled(
      registry
        .statuses()
        .filter((item) => item.state !== 'stopped' && item.state !== 'failed')
        .map((item) => registry.stop(item.siteId)),
    );
    process.exit(0);
  }
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
}
