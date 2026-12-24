import os from 'node:os';
import path from 'node:path';
import { parseNodeRuntimeConfig } from '../../shared/node-runtime-config.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';

/** Resolve only the pinned release's settings and the selected project's verified data directory. */
export function resolveNodeRuntimeEnvironment(
  projectRoot: string,
  projectId: string,
  manifest: string,
  dataRoot = path.join(os.homedir(), '.local', 'state', 'pockethost', 'node-project-data'),
): Record<string, string> {
  const config = parseNodeRuntimeConfig(JSON.parse(manifest));
  if (!config.persistentData) return config.environment;
  const data = new NodeProjectDataScope(projectRoot, dataRoot).inspect(projectId);
  if (
    data.state !== 'owned-private' ||
    Object.values(data.categories).some((category) => category.directoryCount < 1)
  )
    throw new Error('Prepare private application data storage before deployment');
  return { ...config.environment, POCKETHOST_DATA_DIR: path.join(dataRoot, projectId) };
}
