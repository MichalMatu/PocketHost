function closeServer(server) {
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(resolve));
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
}) {
  const listeners = new Map();
  await Promise.all(
    Array.from({ length: portCount }, async (_, index) => {
      const port = firstPort + index;
      const server = createOrigin({
        resolveTarget: () => resolvePort(port),
        allowRequest: (request) => allowRequest(request, port),
      });
      try {
        await new Promise((resolve, reject) => {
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
