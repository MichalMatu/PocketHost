import { createPythonApplicationOrigin } from './public-node-origin.mjs';
import { startApplicationLanPool } from './application-lan-pool.mjs';
import { setPythonLanPort } from './python-lan-ports.ts';
import {
  PythonProjectRuntime,
  PYTHON_FIRST_PORT,
  PYTHON_PORT_COUNT,
} from './python-project-runtime.ts';

export function configuredPythonLanContainer(env) {
  const container = env.POCKETHOST_PYTHON_CONTAINER;
  return env.POCKETHOST_ENABLE_OWNED_SITE_DEV === '1' &&
    env.POCKETHOST_NODE_ACCESS_MODE === 'trusted-lan' &&
    typeof container === 'string' &&
    /^[a-z][a-z0-9-]{0,62}$/.test(container)
    ? container
    : null;
}

/** Private LAN only, with the same trusted-subnet admission as Node. */
export async function startPythonLanOrigins({ bind, container, allowRequest }) {
  const runtime = new PythonProjectRuntime({ container });
  return startApplicationLanPool({
    bind,
    firstPort: PYTHON_FIRST_PORT,
    portCount: PYTHON_PORT_COUNT,
    allowRequest,
    resolvePort: (port) => runtime.resolveApplicationPort(port),
    createOrigin: createPythonApplicationOrigin,
    setListening: setPythonLanPort,
  });
}
