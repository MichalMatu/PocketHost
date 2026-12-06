import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QuickTunnelRegistry, QuickTunnelSession } from './quick-tunnel-session.mjs';
import { publicationControl, serveQuickTunnelRegistry } from './quick-tunnel-control.mjs';

// The worker owns both loopback origins and the existing direct cloudflared
// children. A panel restart only disconnects its client; no child is signalled.
export async function startPublicationWorker(registry, control, kind = 'site') {
  if (!control) throw new Error('Missing publication control');
  return serveQuickTunnelRegistry(registry, control, kind);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--node'))
    throw new Error('Invalid publication worker mode');
  const kind = args.length ? 'node' : 'site';
  let registry;
  if (kind === 'node') {
    const { NodeRunitHost } = await import('./node-runit-host.ts');
    const runtime = new NodeRunitHost();
    registry = new QuickTunnelRegistry({
      kind,
      createSession: () =>
        new QuickTunnelSession({ kind, resolveOwnedNode: (id) => runtime.publicationTarget(id) }),
    });
  } else {
    registry = new QuickTunnelRegistry();
  }
  const server = await startPublicationWorker(registry, publicationControl(false, kind), kind);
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
