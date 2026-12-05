import { QuickTunnelRegistry } from './quick-tunnel-session.mjs';
import { publicationControl, serveQuickTunnelRegistry } from './quick-tunnel-control.mjs';

// The worker owns both loopback origins and the existing direct cloudflared
// children. A panel restart only disconnects its client; no child is signalled.
const registry = new QuickTunnelRegistry();
const control = publicationControl();
if (!control) throw new Error('Missing publication control');
const server = await serveQuickTunnelRegistry(registry, control);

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
