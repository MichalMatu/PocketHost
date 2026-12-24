import { createServer } from 'node:http';
import type { PanelAuth } from './panel-auth.ts';
import { createRemotePanelIngress } from './remote-panel-ingress.ts';

type Options = NonNullable<Parameters<typeof createRemotePanelIngress>[1]> & { port?: number };

export type RemotePanelLoopback = {
  origin: string;
  close: () => Promise<void>;
};

/** Own one opt-in loopback listener. No caller starts this for the LAN panel. */
export async function startRemotePanelLoopback(
  auth: PanelAuth,
  options?: Options,
): Promise<RemotePanelLoopback | null> {
  if (!options) return null;
  const port = options.port ?? 0;
  if (port !== 0 && port !== 18881) throw new Error('Remote panel requires its dedicated port');
  const handle = createRemotePanelIngress(auth, options);
  const server = createServer({
    requestTimeout: 15_000,
    headersTimeout: 8_000,
    keepAliveTimeout: 2_000,
  }, (request, response) => {
    void handle(request, response).catch(() => {
      if (response.headersSent) { response.destroy(); return; }
      response.setHeader('Cache-Control', 'no-store');
      response.writeHead(503).end();
    });
  });
  const sockets = new Set<import('node:net').Socket>();
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  let closing: Promise<void> | undefined;
  const close = () => closing ??= new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    for (const socket of sockets) socket.destroy();
  });
  await new Promise<void>((resolve, reject) => {
    function fail(error: Error) { server.off('listening', ready); reject(error); }
    function ready() { server.off('error', fail); resolve(); }
    server.once('error', fail);
    server.once('listening', ready);
    server.listen({ host: '127.0.0.1', port, exclusive: true });
  });
  // Only the server created above is closed. No process or existing gateway is touched.
  server.on('error', () => { void close().catch(() => undefined); });
  const address = server.address();
  if (!address || typeof address === 'string' || address.address !== '127.0.0.1') {
    await close();
    throw new Error('Remote panel failed to bind loopback');
  }
  return { origin: 'http://127.0.0.1:' + address.port, close };
}
