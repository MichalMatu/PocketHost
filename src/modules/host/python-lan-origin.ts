import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { closePythonTrafficPool, observePythonTraffic } from './python-traffic.ts';
import { createPythonApplicationOrigin } from './public-node-origin.mjs';
import { startApplicationLanPool } from './application-lan-pool.ts';
import { setPythonLanPort } from './python-lan-ports.ts';
import {
  PythonProjectRuntime,
  PYTHON_FIRST_PORT,
  PYTHON_PORT_COUNT,
} from './python-project-runtime.ts';

export function configuredPythonLanContainer(env: NodeJS.ProcessEnv) {
  const container = env.POCKETHOST_PYTHON_CONTAINER;
  return env.POCKETHOST_ENABLE_OWNED_SITE_DEV === '1' &&
    env.POCKETHOST_NODE_ACCESS_MODE === 'trusted-lan' &&
    typeof container === 'string' &&
    /^[a-z][a-z0-9-]{0,62}$/.test(container)
    ? container
    : null;
}

/** Private LAN only, with the same trusted-subnet admission as Node. */
export async function startPythonLanOrigins({
  bind,
  container,
  allowRequest,
}: {
  bind: string;
  container: string;
  allowRequest: (request: IncomingMessage, port: number) => number;
}) {
  const runtime = new PythonProjectRuntime({ container });
  const projectRoot = path.join(os.homedir(), 'PocketHost-PythonProjects');
  const pool = await startApplicationLanPool({
    bind,
    firstPort: PYTHON_FIRST_PORT,
    portCount: PYTHON_PORT_COUNT,
    allowRequest,
    resolvePort: (port) => runtime.resolveApplicationPort(port),
    createOrigin: (options) =>
      createPythonApplicationOrigin({
        ...options,
        observeResponse: (
          target: { projectId: string },
          request: IncomingMessage,
          response: ServerResponse,
        ) => observePythonTraffic(path.join(projectRoot, target.projectId), request, response),
      }),
    setListening: setPythonLanPort,
  });
  return {
    close: async () => {
      await pool.close();
      await closePythonTrafficPool(projectRoot);
    },
  };
}
