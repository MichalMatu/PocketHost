import os from 'node:os';
import path from 'node:path';
import { createNodeApplicationOrigin } from './public-node-origin.mjs';
import { FIRST_PORT, PORT_COUNT, RUNTIME_MARKER, stored } from './node-runit-records.ts';
import { absent, privateText } from './node-runit-storage.ts';
import { setNodeLanPort } from './node-lan-ports.ts';
import { NodeProjectHost } from './node-project-host.ts';
import { NodeRunitHost } from './node-runit-host.ts';

/** Use the catalog only to narrow the candidate, then reuse the existing
 * exact owned runtime admission. The incoming request cannot select a host.
 */
export async function resolveNodeLanPort(port, { projects, readRecord, target }) {
  const ids = projects()
    .filter((project) => readRecord(project.id)?.port === port)
    .map((project) => project.id);
  if (ids.length !== 1) return null;
  const resolved = await target(ids[0]);
  return resolved?.projectId === ids[0] && resolved.port === port ? resolved : null;
}

function defaultResolver() {
  const root = path.join(os.homedir(), 'PocketHost-NodeProjects');
  const catalog = new NodeProjectHost(root);
  const runtime = new NodeRunitHost(root);
  return (port) =>
    resolveNodeLanPort(port, {
      projects: () => catalog.list(),
      readRecord: (id) => {
        const file = path.join(root, id, RUNTIME_MARKER);
        return absent(file) ? null : stored(privateText(file), id);
      },
      target: (id) => runtime.publicationTarget(id),
    });
}

function closeServer(server) {
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(resolve));
}

/** The app's loopback port is also its exact private-interface port.
 * A port collision affects only that app address, never admin or Static.
 */
export async function startNodeLanOrigins({ bind, allowRequest, resolvePort = defaultResolver() }) {
  const listeners = new Map();
  await Promise.all(
    Array.from({ length: PORT_COUNT }, async (_, index) => {
      const port = FIRST_PORT + index;
      const server = createNodeApplicationOrigin({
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
        setNodeLanPort(port, true);
        server.once('close', () => setNodeLanPort(port, false));
      } catch {
        // An existing listener is never adopted or stopped.
      }
    }),
  );
  return {
    close: async () => {
      await Promise.all(
        Array.from(listeners, ([port, server]) => {
          setNodeLanPort(port, false);
          return closeServer(server);
        }),
      );
      listeners.clear();
    },
  };
}
