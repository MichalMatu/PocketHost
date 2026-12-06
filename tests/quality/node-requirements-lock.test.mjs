import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeDependencyPreparer } from '../../src/modules/host/node-dependency-preparer.ts';

const pkg = {
  name: 'requirements-fixture',
  version: '1.0.0',
  scripts: { start: 'node server.mjs', build: 'vite build' },
  dependencies: { 'is-odd': '^3.0.0' },
};
const lock = {
  name: pkg.name,
  version: pkg.version,
  lockfileVersion: 3,
  packages: {
    '': { name: pkg.name, version: pkg.version, dependencies: pkg.dependencies },
    'node_modules/is-odd': {
      version: '3.0.1',
      resolved: 'https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz',
      integrity: 'sha512-' + 'A'.repeat(86) + '==',
    },
  },
};
function fixture(t, execute) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'pockethost-requirements-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'projects');
  const projects = new NodeProjectHost(root);
  const project = projects.create('Requirements fixture');
  const preparer = new NodeDependencyPreparer(projects, root, () => false, execute);
  const request = { packageJson: pkg, expectedCandidate: null, expectedRevision: 0 };
  return { root, projects, project, preparer, request };
}

test('resolves a lock without scripts, installation, staging or changing the project', async (t) => {
  let count = 0;
  const f = fixture(t, async (directory, args) => {
    count++;
    assert.deepEqual(
      [...args],
      [
        'install',
        '--package-lock-only',
        '--lockfile-version=3',
        '--ignore-scripts',
        '--no-bin-links',
        '--no-audit',
        '--no-fund',
        '--workspaces=false',
        '--registry=https://registry.npmjs.org',
      ],
    );
    assert.deepEqual(JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')), {
      name: pkg.name,
      version: pkg.version,
      dependencies: pkg.dependencies,
    });
    writeFileSync(path.join(directory, 'package-lock.json'), JSON.stringify(lock));
  });
  assert.deepEqual(await f.preparer.resolveLock(f.project.id, f.request), {
    packageLock: lock,
    candidateRelease: null,
    revision: 0,
  });
  assert.equal(count, 1);
  assert.deepEqual(f.projects.inspect(f.project.id), f.project);
  assert.ok(!readdirSync(f.root).includes('.node-ports.lock'));
  assert.ok(
    !readdirSync(path.join(f.root, f.project.id)).some((name) => name.startsWith('.node-lock-')),
  );
});

test('refuses stale candidates, pnpm and non-registry declarations before invoking npm', async (t) => {
  let count = 0;
  const f = fixture(t, async () => {
    count++;
  });
  for (const input of [
    { ...f.request, expectedRevision: 1 },
    { ...f.request, packageJson: { ...pkg, packageManager: 'pnpm@9.0.0' } },
    { ...f.request, packageJson: { ...pkg, dependencies: { 'is-odd': 'file:../other' } } },
    { ...f.request, packageJson: { ...pkg, overrides: { 'is-odd': '3.0.1' } } },
  ]) {
    await assert.rejects(f.preparer.resolveLock(f.project.id, input));
  }
  assert.equal(count, 0);
});

test('rejects incompatible npm lock output and removes only scratch state', async (t) => {
  const f = fixture(t, async (directory) => {
    writeFileSync(
      path.join(directory, 'package-lock.json'),
      JSON.stringify({
        ...lock,
        packages: { ...lock.packages, '': { ...lock.packages[''], dependencies: {} } },
      }),
    );
  });
  await assert.rejects(f.preparer.resolveLock(f.project.id, f.request), /disagrees/);
  assert.deepEqual(f.projects.inspect(f.project.id), f.project);
  assert.ok(!readdirSync(f.root).includes('.node-ports.lock'));
  assert.ok(
    !readdirSync(path.join(f.root, f.project.id)).some((name) => name.startsWith('.node-lock-')),
  );
});
