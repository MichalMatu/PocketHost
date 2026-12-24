import type { IncomingMessage, Server } from 'node:http';

type Target = { projectId: string; port: number };
type ResolveTarget = () => Target | null | Promise<Target | null>;
type OriginOptions = {
  resolveTarget: ResolveTarget;
  allowRequest: (request: IncomingMessage) => number;
};

interface PoolOptions {
  bind: string;
  firstPort: number;
  portCount: number;
  allowRequest: (request: IncomingMessage, port: number) => number;
  resolvePort: (port: number) => ReturnType<ResolveTarget>;
  createOrigin: (options: OriginOptions) => Server;
  setListening: (port: number, active: boolean) => void;
}

function closeServer(server: Server) {
  server.closeAllConnections?.();
  return new Promise<void>((resolve) => server.close(() => resolve()));
}

/** The app's loopback port is also its exact private-interface port.
 * A collision affects only that app address; never adopt another listener.
 */
export async function startApplicationLanPool({
  bind,
  firstPort,
  portCount,
  allowRequest,
  resolvePort,
  createOrigin,
  setListening,
}: PoolOptions) {
  const listeners = new Map<number, Server>();
  await Promise.all(
    Array.from({ length: portCount }, async (_, index) => {
      const port = firstPort + index;
      const server = createOrigin({
        resolveTarget: () => resolvePort(port),
        allowRequest: (request) => allowRequest(request, port),
      });
      try {
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen(port, bind, () => {
            server.off('error', reject);
            resolve();
          });
        });
        listeners.set(port, server);
        setListening(port, true);
        server.once('close', () => setListening(port, false));
      } catch {
        // An existing listener is never adopted or stopped.
      }
    }),
  );
  return {
    close: async () => {
      await Promise.all(
        Array.from(listeners, ([port, server]) => {
          setListening(port, false);
          return closeServer(server);
        }),
      );
      listeners.clear();
    },
  };
}
