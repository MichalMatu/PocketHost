import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { requireHostingStageHeadroom } from '../../src/modules/host/hosting-staging-headroom.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { stageStaticRelease } from '../../src/modules/host/site-fleet-storage.ts';

const reserve = 64n * 1024n * 1024n;
function withDisk(t, available, action) {
  const stub = t.mock.method(fs, 'statfsSync', () => ({
    bsize: 1n,
    blocks: reserve * 4n,
    bavail: available,
  }));
  syncBuiltinESMExports();
  try {
    return action();
  } finally {
    stub.mock.restore();
    syncBuiltinESMExports();
  }
}
function nodeSource(version) {
  return {
    packageJson: { name: 'pocket-node-test', version, scripts: { start: 'node server.mjs' } },
    packageLock: {
      name: 'pocket-node-test',
      version,
      lockfileVersion: 3,
      packages: { '': { name: 'pocket-node-test', version } },
    },
    serverSource: 'console.log("fixture")',
  };
}
function pythonSource(commit) {
  return {
    repository: 'owner/repo',
    commit: commit.repeat(40),
    directory: '',
    files: { 'server.py': Buffer.from('print("fixture")') },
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
  };
}
test('release staging headroom follows current filesystem available bytes and existing reserve', (t) => {
  withDisk(t, reserve + 10n, () => {
    requireHostingStageHeadroom(os.tmpdir(), 10, 'fixture');
    assert.throws(
      () => requireHostingStageHeadroom(os.tmpdir(), 11, 'fixture'),
      /disk headroom unavailable/,
    );
  });
  withDisk(t, -1n, () =>
    assert.throws(
      () => requireHostingStageHeadroom(os.tmpdir(), 0, 'fixture'),
      /disk headroom unavailable/,
    ),
  );
});
test('low disk refusal leaves prior releases and catalog candidates unchanged across runtime writers', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosting-headroom-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const n = new NodeProjectHost(path.join(root, 'node'));
  const np = n.create('Node disk fixture');
  const nf = n.stage(np.id, nodeSource('1.0.0')).project;
  const pyroot = path.join(root, 'python');
  fs.mkdirSync(pyroot, { mode: 0o700 });
  const p = new PythonProjectHost(pyroot);
  const pp = p.create('Python disk fixture');
  const pf = p.stage(pp.id, null, pythonSource('a'));
  const releases = path.join(root, 'static');
  fs.mkdirSync(releases, { mode: 0o700 });
  const file = (text) => [{ name: 'index.html', bytes: Buffer.from(text) }];
  const sf = stageStaticRelease(releases, file('<html>A</html>'));
  const nodeReleases = path.join(root, 'node', np.id, 'releases');
  const nodeBefore = fs.readdirSync(nodeReleases);
  const pythonBefore = p.releaseIds(pp.id);
  const staticBefore = fs.readdirSync(releases);
  withDisk(t, reserve, () => {
    assert.throws(() => n.stage(np.id, nodeSource('1.0.1')), /disk headroom unavailable/);
    assert.throws(
      () => p.stage(pp.id, pf.candidateRelease, pythonSource('b')),
      /disk headroom unavailable/,
    );
    assert.throws(
      () => stageStaticRelease(releases, file('<html>B</html>')),
      /disk headroom unavailable/,
    );
  });
  assert.equal(n.inspect(np.id).candidateRelease, nf.candidateRelease);
  assert.equal(p.inspect(pp.id).candidateRelease, pf.candidateRelease);
  assert.deepEqual(fs.readdirSync(nodeReleases), nodeBefore);
  assert.deepEqual(p.releaseIds(pp.id), pythonBefore);
  assert.deepEqual(fs.readdirSync(releases), staticBefore);
  assert.equal(fs.readFileSync(path.join(releases, sf, 'index.html'), 'utf8'), '<html>A</html>');
});
