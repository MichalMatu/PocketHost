import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { createHash } from 'node:crypto';
import { withStagedSourceArtifact } from '../../src/modules/host/hosting-source-artifact.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { retireNodeProject } from '../../src/modules/host/node-project-retirement.ts';
import {
  inspectDraftArchive,
  restoreDraftArchive,
} from '../../src/modules/host/hosting-draft-restore.ts';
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
    projects.inspectRelease(project.id, staged.candidateRelease, options.pythonContainer)
      .preparation,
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
  assert.throws(
    () => restoreDraftArchive(options, project.id, approve('bad')),
    /never-provisioned/,
  );
  assert.deepEqual(projects.list(), []);
  assert.equal(existsSync(path.join(archive, project.id, 'retirement.json')), true);
});

test('HLC restores staged Node releases with prior candidate and refuses changed source', async (t) => {
  const options = fixture(t, 'node');
  const projects = new NodeProjectHost(options.root);
  const created = projects.create('Staged Node fixture');
  const source = (version) => ({
    packageJson: { name: 'node-fixture', version, scripts: { start: 'node server.mjs' } },
    packageLock: {
      name: 'node-fixture',
      version,
      lockfileVersion: 3,
      packages: { '': { name: 'node-fixture', version } },
    },
    serverSource: 'console.log("fixture");',
  });
  const first = projects.stage(created.id, source('1.0.0')).project;
  const second = projects.stage(created.id, source('1.0.1')).project;
  await retireNodeProject({
    root: options.root,
    id: created.id,
    approval: {
      approved: true,
      expectedRevision: second.deploymentCount,
      expectedCandidate: second.candidateRelease,
      expectedActiveRelease: null,
    },
    inspect: () => projects.inspect(created.id),
    record: () => null,
    stopped: async () => false,
    detach: async () => assert.fail('Unexpected runtime detach'),
    catalog: () => projects.list(),
  });
  const archive = path.join(options.root + '-retired', created.id, 'project');
  const filename = path.join(archive, 'releases', first.candidateRelease, 'server.mjs');
  const original = readFileSync(filename);
  const revision = inspectDraftArchive(options, created.id).revision;
  writeFileSync(filename, 'tampered');
  assert.throws(
    () => restoreDraftArchive(options, created.id, approve(revision)),
    /digest mismatch/,
  );
  assert.deepEqual(projects.list(), []);
  writeFileSync(filename, original);
  assert.deepEqual(restoreDraftArchive(options, created.id, approve(revision)), {
    restored: created.id,
    state: 'not-provisioned',
  });
  assert.deepEqual(projects.inspect(created.id), second);
  assert.equal(projects.candidates(created.id).length, 2);
  assert.equal(projects.restoreCandidate(created.id).candidateRelease, first.candidateRelease);
});

test('HLC mixed legacy and compact Node archive binds every payload byte to restore approval', async (t) => {
  const options = fixture(t, 'node');
  const projects = new NodeProjectHost(options.root);
  const created = projects.create('Mixed compact draft fixture');
  const pkg = { name: 'compact-draft', version: '1.0.0', scripts: { start: 'node server.mjs' } };
  const lock = {
    name: pkg.name,
    version: pkg.version,
    lockfileVersion: 3,
    packages: { '': { name: pkg.name, version: pkg.version } },
  };
  const first = projects.stage(
    created.id,
    { packageJson: pkg, packageLock: lock, serverSource: 'console.log("legacy")' },
    null,
    0,
  ).project;
  const records = new Map([
    ['package.json', Buffer.from(JSON.stringify(pkg))],
    ['package-lock.json', Buffer.from(JSON.stringify(lock))],
    ['server.mjs', Buffer.from('console.log("compact")')],
    ['src/fixture.js', Buffer.from('export const value = 1;')],
  ]);
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const entries = Array.from(records, ([relative, data]) => ({
    relative,
    bytes: data.length,
    sha256: hash(data),
  }));
  const staging = path.join(path.dirname(options.root), 'staging');
  mkdirSync(staging, { mode: 0o700 });
  const second = await withStagedSourceArtifact(
    staging,
    entries,
    {
      maxFiles: 64,
      maxFileBytes: 1100 * 1024,
      maxTotalBytes: 8 * 1024 * 1024,
      maxPathBytes: 160,
      maxDepth: 8,
    },
    (entry) => [records.get(entry.relative)],
    (artifact) =>
      projects.stageArtifact(created.id, artifact, first.candidateRelease, first.deploymentCount)
        .project,
  );
  const compact = projects.release(created.id, second.candidateRelease);
  const legacy = projects.release(created.id, first.candidateRelease);
  assert.equal(legacy.sourceRevisionEvidence, JSON.stringify(legacy.source));
  const data = path.join(options.nodeDataRoot, created.id);
  mkdirSync(data, { mode: 0o700 });
  writeFileSync(path.join(data, 'keep.txt'), 'retained', { mode: 0o600 });
  await retireNodeProject({
    root: options.root,
    id: created.id,
    approval: {
      approved: true,
      expectedRevision: second.deploymentCount,
      expectedCandidate: second.candidateRelease,
      expectedActiveRelease: null,
    },
    inspect: () => projects.inspect(created.id),
    record: () => null,
    stopped: async () => false,
    detach: async () => assert.fail('Unexpected runtime detach'),
    catalog: () => projects.list(),
  });
  const archive = path.join(options.root + '-retired', created.id, 'project');
  const release = path.join(archive, 'releases', second.candidateRelease);
  const file = path.join(release, 'src/fixture.js');
  const manifestPath = path.join(release, '.pockethost-node-artifact.json');
  const proofName = compact.sourceProofFiles.find(
    (name) => name !== '.pockethost-node-artifact.json',
  );
  const proofPath = path.join(release, proofName);
  const old = readFileSync(file),
    oldManifest = readFileSync(manifestPath),
    oldProof = readFileSync(proofPath);
  const revision = inspectDraftArchive(options, created.id).revision;
  const changed = Buffer.from('export const value = 2;');
  assert.equal(changed.length, old.length);
  writeFileSync(file, changed);
  assert.throws(
    () => restoreDraftArchive(options, created.id, approve(revision)),
    /bytes or identity changed/,
  );
  assert.deepEqual(projects.list(), []);
  const updatedManifest = JSON.parse(oldManifest);
  const entry = updatedManifest.find((item) => item.relative === 'src/fixture.js');
  entry.sha256 = hash(changed);
  const manifestBytes = Buffer.from(JSON.stringify(updatedManifest));
  writeFileSync(manifestPath, manifestBytes);
  const proof = JSON.parse(oldProof);
  proof.artifactDigest = hash(manifestBytes);
  writeFileSync(proofPath, JSON.stringify(proof) + '\n');
  const changedRevision = inspectDraftArchive(options, created.id).revision;
  assert.notEqual(changedRevision, revision);
  assert.throws(() => restoreDraftArchive(options, created.id, approve(revision)), /changed/);
  assert.deepEqual(projects.list(), []);
  writeFileSync(file, old);
  writeFileSync(manifestPath, oldManifest);
  writeFileSync(proofPath, oldProof);
  assert.deepEqual(restoreDraftArchive(options, created.id, approve(revision)), {
    restored: created.id,
    state: 'not-provisioned',
  });
  assert.deepEqual(projects.inspect(created.id), second);
  assert.equal(projects.candidates(created.id).length, 2);
  assert.deepEqual(
    projects.release(created.id, second.candidateRelease).sourceFiles,
    compact.sourceFiles,
  );
  assert.equal(
    projects.release(created.id, first.candidateRelease).sourceRevisionEvidence,
    legacy.sourceRevisionEvidence,
  );
  assert.equal(readFileSync(path.join(data, 'keep.txt'), 'utf8'), 'retained');
  assert.equal(existsSync(path.join(options.serviceRoot, nodeHostingUnitName(created.id))), false);
  assert.equal(projects.restoreCandidate(created.id).candidateRelease, first.candidateRelease);
});
