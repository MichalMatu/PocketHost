import { execFile, spawnSync } from 'node:child_process';
import path from 'node:path';
import { PREFIX } from './node-runit-records.ts';
import {
  parseNodeDirectEntrypoint,
  reviewNodeToolchain,
  type NodeDependencyPlan,
} from '../../shared/node-dependency-plan.ts';

export function nodeToolVersions(): { nodeVersion: string | null; npmVersion: string | null } {
  const node = spawnSync(PREFIX + '/bin/node', ['--version'], {
    encoding: 'utf8',
    shell: false,
    timeout: 1500,
    maxBuffer: 128,
  });
  const npm = spawnSync(PREFIX + '/bin/npm', ['--version'], {
    encoding: 'utf8',
    shell: false,
    timeout: 1500,
    maxBuffer: 128,
  });
  return {
    nodeVersion: node.status === 0 ? node.stdout.trim() : null,
    npmVersion: npm.status === 0 ? npm.stdout.trim() : null,
  };
}

export function readNodeToolVersions(): Promise<ReturnType<typeof nodeToolVersions>> {
  const version = (tool: 'node' | 'npm') =>
    new Promise<string | null>((resolve) => {
      execFile(
        PREFIX + '/bin/' + tool,
        ['--version'],
        { encoding: 'utf8', shell: false, timeout: 1500, maxBuffer: 128 },
        (error, stdout) => resolve(error ? null : stdout.trim()),
      );
    });
  return Promise.all([version('node'), version('npm')]).then(([nodeVersion, npmVersion]) => ({
    nodeVersion,
    npmVersion,
  }));
}

export function checkNodeReleaseSyntax(
  folder: string,
  release: string,
  entrypoint = 'server.mjs',
): {
  release: string;
  status: 'syntax-valid' | 'syntax-invalid';
  executed: false;
} {
  if (parseNodeDirectEntrypoint('node ' + entrypoint) !== entrypoint)
    throw new RangeError('Invalid reviewed Node entrypoint');
  const result = spawnSync(PREFIX + '/bin/node', ['--check', path.join(folder, entrypoint)], {
    cwd: folder,
    encoding: 'utf8',
    shell: false,
    timeout: 3000,
    maxBuffer: 4096,
    env: { ...process.env, NODE_OPTIONS: undefined },
  });
  // This is deliberately not npm run build: no package scripts or source execution.
  if (result.error) throw new Error('Node syntax verification unavailable');
  return {
    release,
    status: result.status === 0 ? 'syntax-valid' : 'syntax-invalid',
    executed: false,
  };
}

export function nodeToolchain(
  plan: NodeDependencyPlan,
  versions = nodeToolVersions(),
): {
  nodeVersion: string | null;
  npmVersion: string | null;
  status: 'blocked' | 'review-required';
  missingTools: string[];
  conflicts: string[];
} {
  const { nodeVersion, npmVersion } = versions;
  const tools = reviewNodeToolchain(plan, { node: nodeVersion, npm: npmVersion });
  return {
    nodeVersion,
    npmVersion,
    status: tools.status,
    missingTools: tools.missingTools,
    conflicts: tools.conflicts,
  };
}
