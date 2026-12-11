import { execFile, spawnSync } from 'node:child_process';
import { PREFIX } from './node-runit-records.ts';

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
