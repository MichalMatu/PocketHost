import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { retireNodeProject } from '../../src/modules/host/node-project-retirement.ts';
import { inspectDraftArchive, restoreDraftArchive } from '../../src/modules/host/hosting-draft-restore.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';

function fixture(t, kind) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'pockethost-draft-restore-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const name of ['projects', 'services', 'logs', 'registry', 'data'])
    mkdirSync(path.join(home, name), { mode: 0o700 });
  return {
    kind,
    root: path.join(home, 'projects'),
    serviceRoot: path.join(home, 'services'),
    logRoot: path.join(home, 'logs'),
    registerFile: path.join(home, 'registry', 'services.json'),
    nodeDataRoot: path.join(home, 'data'),
    pythonContainer: 'pockethost-python-qa',
  };
}

const approve = (expectedRevision) => ({ approved: true, expectedRevision });

test('HLC restores empty Node draft, preserves detached data and blocks a service collision', async (t) => {
  const options = fixture(t, 'node');
  const projects = new NodeProjectHost(options.root);
  const project = projects.create('Node draft');
  const data = path.join(options.nodeDataRoot, project.id);
  mkdirSync(data, { mode: 0o700 });
  writeFileSync(path.join(data, 'keep.txt'), 'retained', { mode: 0o600 });
  await retireNodeProject({
    root: options.root,
    id: project.id,
    approval: {
      approved: true,
      expectedRevision: 0,
      expectedCandidate: null,
      expectedActiveRelease: null,
    },
    inspect: () => projects.inspect(project.id),
    record: () => null,
    stopped: async () => false,
    detach: async () => assert.fail('Unexpected runtime detach'),
    catalog: () => projects.list(),
  });
  const revision = inspectDraftArchive(options, project.id).revision;
  assert.throws(() => restoreDraftArchive(options, project.id, approve('stale')), /changed/);
  const unit = path.join(options.serviceRoot, nodeHostingUnitName(project.id));
  mkdirSync(unit, { mode: 0o700 });
  assert.throws(() => restoreDraftArchive(options, project.id, approve(revision)), /collision/);
  rmSync(unit, { recursive: true });
  assert.deepEqual(restoreDraftArchive(options, project.id, approve(revision)), {
    restored: project.id,
    state: 'not-provisioned',
  });
  assert.equal(projects.inspect(project.id).id, project.id);
  assert.equal(readFileSync(path.join(data, 'keep.txt'), 'utf8'), 'retained');
  assert.equal(existsSync(path.join(options.root + '-retired', project.id)), false);
  assert.equal(existsSync(unit), false);
});

test('HLC restores untouched staged Python source without provisioning', (t) => {
  const options = fixture(t, 'python');
  const projects = new PythonProjectHost(options.root);
  const project = projects.create('Python draft');
  const staged = projects.stage(project.id, null, {
    repository: 'owner/repo',
    commit: 'a'.repeat(40),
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
    data: {
      layout: 'environment',
      bindings: [{ environment: 'DB_URL', path: 'db/app.db', format: 'sqlite-url' }],
    },
    frontend: null,
    environment: {},
  });
  const archive = path.join(options.root, '.retired');
  mkdirSync(archive, { mode: 0o700 });
  renameSync(path.join(options.root, project.id), path.join(archive, project.id));
  const revision = inspectDraftArchive(options, project.id).revision;
  assert.deepEqual(restoreDraftArchive(options, project.id, approve(revision)), {
    restored: project.id,
    state: 'not-provisioned',
  });
  assert.equal(projects.inspect(project.id).candidateRelease, staged.candidateRelease);
  assert.equal(
    projects.inspectRelease(project.id, staged.candidateRelease, options.pythonContainer).preparation,
    'not-prepared',
  );
  assert.equal(existsSync(path.join(options.serviceRoot, project.id)), false);
  assert.equal(existsSync(path.join(archive, project.id)), false);
});

test('HLC rejects incomplete Python archive before touching active catalog', (t) => {
  const options = fixture(t, 'python');
  const projects = new PythonProjectHost(options.root);
  const project = projects.create('Incomplete fixture');
  const archive = path.join(options.root, '.retired');
  mkdirSync(archive, { mode: 0o700 });
  renameSync(path.join(options.root, project.id), path.join(archive, project.id));
  writeFileSync(path.join(archive, project.id, 'retirement.json'), '{}', { mode: 0o600 });
  assert.throws(() => restoreDraftArchive(options, project.id, approve('bad')), /never-provisioned/);
  assert.deepEqual(projects.list(), []);
  assert.equal(existsSync(path.join(archive, project.id, 'retirement.json')), true);
});
