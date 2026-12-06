import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeProjectDataSnapshots } from '../../src/modules/host/node-project-data-snapshot.ts';
import { prepareNodeMigration } from '../../src/modules/host/node-project-migration.ts';
import { withNodeMigrationPayload } from '../../src/modules/host/node-migration-payload.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-migration-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const roots = {
    projects: path.join(home, 'projects'),
    data: path.join(home, 'data'),
    snapshots: path.join(home, 'snapshots'),
  };
  const projects = new NodeProjectHost(roots.projects);
  const project = projects.create('Migration fixture');
  const source = {
    packageJson: {
      name: 'migration-fixture',
      version: '1.0.0',
      scripts: { start: 'node server.mjs' },
    },
    packageLock: {
      name: 'migration-fixture',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: { '': { name: 'migration-fixture', version: '1.0.0' } },
    },
    serverSource: "import http from 'node:http';\nhttp.createServer().listen(0,'127.0.0.1');",
    extraFiles: { 'src/data.js': 'export const value = 42;' },
  };
  const release = projects.stage(project.id, source).project.candidateRelease;
  const folder = path.join(roots.data, project.id);
  mkdirSync(path.join(folder, 'db'), { recursive: true, mode: 0o700 });
  mkdirSync(path.join(folder, 'uploads', 'empty'), { recursive: true, mode: 0o700 });
  const database = path.join(folder, 'db', 'app.sqlite');
  writeFileSync(database, '', { mode: 0o600 });
  const db = new DatabaseSync(database);
  try {
    db.exec('CREATE TABLE sample(x); INSERT INTO sample VALUES (42)');
  } finally {
    db.close();
  }
  const snapshots = new NodeProjectDataSnapshots(roots.projects, roots.data, roots.snapshots);
  const captured = snapshots.createChecked(project.id, true, () => true);
  const selection = { projectId: project.id, release, snapshot: captured.snapshot };
  return { roots, projects, source, snapshots, selection, folder, database };
}

test('migration proof binds selected release and detached data without writing or starting anything', (t) => {
  const { roots, projects, source, selection, folder, database } = fixture(t);
  const before = readFileSync(database);
  const proof = prepareNodeMigration(roots, selection);
  assert.equal(proof.status, 'inputs-verified');
  assert.equal(proof.consistency, 'independently-verified');
  assert.equal(proof.projectId, selection.projectId);
  assert.equal(proof.source.release, selection.release);
  assert.equal(proof.data.snapshot, selection.snapshot);
  assert.equal(proof.data.files, 1);
  assert.equal(proof.data.directories, 3);
  assert.match(proof.source.sha256, /^[a-f0-9]{64}$/);
  assert.match(proof.data.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(readFileSync(database), before);
  assert.deepEqual(readdirSync(roots.snapshots), [selection.snapshot]);
  assert.equal(projects.inspect(selection.projectId).runtime, 'not-provisioned');

  const next = projects.stage(selection.projectId, {
    ...source,
    extraFiles: { 'src/data.js': 'export const value = 43;' },
  }).project.candidateRelease;
  const changed = prepareNodeMigration(roots, { ...selection, release: next });
  assert.notEqual(changed.source.sha256, proof.source.sha256);
  assert.deepEqual(changed.data, proof.data);
  rmSync(folder, { recursive: true });
  assert.deepEqual(prepareNodeMigration(roots, selection), proof);
});

test('migration refuses a snapshot owned by another project and tampered release bytes', (t) => {
  const { roots, projects, source, selection } = fixture(t);
  const other = projects.create('Other fixture');
  const release = projects.stage(other.id, source).project.candidateRelease;
  assert.throws(() => prepareNodeMigration(roots, { ...selection, projectId: other.id, release }));
  const target = path.join(
    roots.projects,
    selection.projectId,
    'releases',
    selection.release,
    'src/data.js',
  );
  writeFileSync(target, 'tampered');
  assert.throws(() => prepareNodeMigration(roots, selection), /digest mismatch/);
});

test('migration refuses corrupt detached data and v1 snapshots without directory proof', (t) => {
  const { roots, snapshots, selection, database } = fixture(t);
  const manifestPath = path.join(roots.snapshots, selection.snapshot, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const legacy = { ...manifest, schema: 1 };
  delete legacy.directories;
  writeFileSync(manifestPath, JSON.stringify(legacy));
  assert.throws(() => prepareNodeMigration(roots, selection), /directory-complete/);

  writeFileSync(database, 'not SQLite');
  const unchecked = snapshots.create(selection.projectId, true, () => true);
  assert.throws(
    () => prepareNodeMigration(roots, { ...selection, snapshot: unchecked.snapshot }),
    /integrity check/,
  );
  writeFileSync(manifestPath, JSON.stringify(manifest));
  writeFileSync(
    path.join(roots.snapshots, selection.snapshot, 'data', selection.projectId, 'db/app.sqlite'),
    'tampered',
  );
  assert.throws(() => prepareNodeMigration(roots, selection), /integrity mismatch/);
});

test('migration stages one selected release and snapshot; plaintext is removed after consumer', async (t) => {
  const { roots, selection, database, projects } = fixture(t);
  const stage = path.join(path.dirname(roots.projects), 'migration-staging');
  mkdirSync(stage, { mode: 0o700 });
  const expected = prepareNodeMigration(roots, selection);
  const before = readFileSync(database);
  let payloadPath;
  const result = await withNodeMigrationPayload(roots, selection, stage, async (payload, proof) => {
    payloadPath = payload;
    assert.deepEqual(proof, expected);
    assert.deepEqual(readdirSync(payload).sort(), [
      'data',
      'data-manifest.json',
      'migration.json',
      'source.json',
    ]);
    assert.deepEqual(
      JSON.parse(readFileSync(path.join(payload, 'source.json'), 'utf8')),
      projects.release(selection.projectId, selection.release).source,
    );
    assert.deepEqual(
      readFileSync(path.join(payload, 'data', selection.projectId, 'db/app.sqlite')),
      before,
    );
    assert.deepEqual(
      readdirSync(path.join(payload, 'data', selection.projectId, 'uploads/empty')),
      [],
    );
    return 'fixture-consumed';
  });
  assert.equal(result, 'fixture-consumed');
  assert.equal(existsSync(payloadPath), false);
  assert.deepEqual(readdirSync(stage), []);
  assert.deepEqual(readFileSync(database), before);
  assert.deepEqual(readdirSync(roots.snapshots), [selection.snapshot]);

  await assert.rejects(
    withNodeMigrationPayload(roots, selection, stage, async () => {
      throw new Error('fixture consumer failure');
    }),
    /fixture consumer failure/,
  );
  assert.deepEqual(readdirSync(stage), []);
  await assert.rejects(
    withNodeMigrationPayload(roots, selection, roots.snapshots, async () => {}),
    /independent migration staging root/,
  );
});

test('migration data staging rejects stale proof and existing destination without modifying it', (t) => {
  const { roots, selection, snapshots } = fixture(t);
  const { projectId, snapshot } = selection;
  const destination = path.join(path.dirname(roots.projects), 'payload-data');
  assert.throws(
    () => snapshots.stageMigrationData(projectId, snapshot, 'a'.repeat(64), destination),
    /proof changed/,
  );
  assert.equal(existsSync(destination), false);
  const proof = prepareNodeMigration(roots, selection);
  mkdirSync(destination, { mode: 0o700 });
  writeFileSync(path.join(destination, 'sentinel'), 'keep', { mode: 0o600 });
  const stageAgain = () =>
    snapshots.stageMigrationData(projectId, snapshot, proof.data.sha256, destination);
  assert.throws(stageAgain);
  assert.equal(readFileSync(path.join(destination, 'sentinel'), 'utf8'), 'keep');
});
