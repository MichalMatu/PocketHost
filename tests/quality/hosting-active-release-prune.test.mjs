import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { activeReleasePrune } from '../../src/modules/host/hosting-active-release-prune.ts';

for (const kind of ['node', 'python']) {
  test(kind + ' active draft prune rechecks protected references and existing root lock', async (t) => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'hlc-active-prune-'));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    for (const dir of ['projects', 'services', 'logs', 'registry', 'data'])
      mkdirSync(path.join(home, dir), { mode: 0o700 });
    const context = {
      kind,
      root: path.join(home, 'projects'),
      serviceRoot: path.join(home, 'services'),
      logRoot: path.join(home, 'logs'),
      registerFile: path.join(home, 'registry/services.json'),
      nodeDataRoot: path.join(home, 'data'),
      pythonContainer: 'pockethost-python-qa',
    };
    const host =
      kind === 'node' ? new NodeProjectHost(context.root) : new PythonProjectHost(context.root);
    const project = host.create('Prune fixture');
    const ids = [];
    for (let i = 0; i < 3; i++) {
      if (kind === 'node') {
        const version = '1.0.' + i;
        ids.push(
          host.stage(project.id, {
            packageJson: { name: 'prune', version, scripts: { start: 'node server.mjs' } },
            packageLock: {
              name: 'prune',
              version,
              lockfileVersion: 3,
              packages: { '': { name: 'prune', version } },
            },
            serverSource: 'console.log(' + i + ');',
          }).project.candidateRelease,
        );
      } else {
        ids.push(
          host.stage(project.id, ids.at(-1) ?? null, {
            repository: 'owner/repo',
            commit: String(i).repeat(40),
            directory: '',
            files: { 'server.py': Buffer.from('print(' + i + ')') },
            runtime: {
              source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
              profile: 'debian12-arm64',
              guestPackages: [],
              entrypointArgs: [],
              initializationArgs: null,
            },
            http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
            data: { layout: 'environment', bindings: [] },
            frontend: null,
            environment: {},
          }).candidateRelease,
        );
      }
    }
    const prune = (release, revision) =>
      activeReleasePrune(context, undefined, project.id, release, revision);
    await assert.rejects(prune(ids[2]), /Protected/);
    if (kind === 'node') await assert.rejects(prune(ids[1]), /Protected/);
    const review = await prune(ids[0]);
    const lock = path.join(
      context.root,
      kind === 'node' ? '.node-ports.lock' : '.h3-standalone-lifecycle.lock',
    );
    writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
    await assert.rejects(prune(ids[0], review.revision));
    rmSync(lock);
    await assert.rejects(prune(ids[0], '0'.repeat(64)), /revision changed/);
    assert.equal((await prune(ids[0], review.revision)).deleted, ids[0]);
    assert.equal(host.inspect(project.id).candidateRelease, ids[2]);
    assert.equal(existsSync(path.join(context.root, project.id, 'releases', ids[0])), false);
    assert.equal(existsSync(path.join(context.root, project.id, 'releases', ids[1])), true);
  });
}
