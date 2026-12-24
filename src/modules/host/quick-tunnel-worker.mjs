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
  if (args.length && (args.length !== 1 || !['--node', '--python'].includes(args[0])))
    throw new Error('Invalid publication worker mode');
  const kind = args[0] === '--python' ? 'python' : args[0] === '--node' ? 'node' : 'site';
  let registry;
  if (kind === 'node') {
    const { NodeRunitHost } = await import('./node-runit-host.ts');
    const runtime = new NodeRunitHost();
    registry = new QuickTunnelRegistry({
      kind,
      createSession: () =>
        new QuickTunnelSession({ kind, resolveOwnedNode: (id) => runtime.publicationTarget(id) }),
    });
  } else if (kind === 'python') {
    const { PythonProjectRuntime } = await import('./python-project-runtime.ts');
    const runtime = new PythonProjectRuntime({
      container: process.env.POCKETHOST_PYTHON_CONTAINER,
    });
    registry = new QuickTunnelRegistry({
      kind,
      createSession: () =>
        new QuickTunnelSession({ kind, resolveOwnedPython: (id) => runtime.applicationTarget(id) }),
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
