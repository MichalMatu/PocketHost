import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { preparePythonProjectData } from '../../src/modules/host/python-project-data.ts';
import { pythonProjectRuntimeFixture as fixture } from '../../scripts/quality/python-project-runtime-fixture.mjs';

test('fixed working-root source placeholders never overwrite existing persistent data', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-data-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sourceRoot = path.join(root, 'source');
  const dataRoot = path.join(root, 'data');
  for (const dir of [sourceRoot, dataRoot, path.join(sourceRoot, 'app')])
    mkdirSync(dir, { mode: 0o700 });
  writeFileSync(path.join(sourceRoot, 'server.py'), 'fixture', { mode: 0o600 });
  const spec = {
    sourceRoot,
    dataRoot,
    sourceEntries: ['server.py', 'app'],
    data: {
      layout: 'persistent-working-root',
      paths: ['state/app.db', 'uploads'],
    },
  };
  preparePythonProjectData(spec, ['uploads']);
  preparePythonProjectData(spec, ['uploads']);
  writeFileSync(path.join(dataRoot, 'app/local.txt'), 'retained', { mode: 0o600 });
  assert.throws(() => preparePythonProjectData(spec, ['uploads']), /conflicts/);
  assert.throws(() => preparePythonProjectData(spec, ['../other']), /Invalid/);
  assert.equal(readFileSync(path.join(dataRoot, 'app/local.txt'), 'utf8'), 'retained');
});

test('offline data inventory includes SQLite sidecars and excludes fixed source mounts', async (t) => {
  const { host, projects, stage, projectRoot, commands } = fixture(t);
  const project = projects.create('Python inventory');
  const release = stage(project, null, 'a', {
    layout: 'persistent-working-root',
    paths: ['state/app.db', 'uploads'],
  });
  await host.provision(project.id, release, ['uploads'], true);
  const data = path.join(projectRoot, project.id, 'data');
  writeFileSync(path.join(data, 'state/app.db'), 'db', { mode: 0o600 });
  writeFileSync(path.join(data, 'state/app.db-wal'), 'wal', { mode: 0o600 });
  writeFileSync(path.join(data, 'uploads/photo.jpg'), 'image', { mode: 0o600 });
  const result = await host.dataInventory(project.id);
  assert.equal(result.release, release);
  assert.deepEqual(result.files, [
    { path: 'state/app.db', bytes: 2 },
    { path: 'state/app.db-wal', bytes: 3 },
    { path: 'uploads/photo.jpg', bytes: 5 },
  ]);
  assert.deepEqual(result.directories, ['state', 'uploads']);
  assert.equal(result.totalBytes, 10);
  assert.deepEqual(commands, []);
  writeFileSync(path.join(data, 'unreviewed.txt'), 'retained', { mode: 0o600 });
  await assert.rejects(host.dataInventory(project.id), /Unreviewed/);
  unlinkSync(path.join(data, 'unreviewed.txt'));
  writeFileSync(path.join(data, 'server.py'), 'retained', { mode: 0o600 });
  await assert.rejects(host.dataInventory(project.id), /placeholder/);
  assert.equal(readFileSync(path.join(data, 'server.py'), 'utf8'), 'retained');
  writeFileSync(path.join(data, 'server.py'), '');
  await host.start(project.id, true);
  await assert.rejects(host.dataInventory(project.id), /stopped/);
  await host.stop(project.id, true);
});

test('offline detached Python snapshot copies data and sidecars but not source mounts', async (t) => {
  const { host, projects, stage, projectRoot, root, commands } = fixture(t);
  const project = projects.create('Python snapshot');
  const release = stage(project, null, 'a', {
    layout: 'persistent-working-root',
    paths: ['state/app.db', 'uploads'],
  });
  await host.provision(project.id, release, ['uploads'], true);
  const data = path.join(projectRoot, project.id, 'data');
  writeFileSync(path.join(data, 'state/app.db'), 'fixture database', { mode: 0o600 });
  writeFileSync(path.join(data, 'state/app.db-wal'), 'fixture wal', { mode: 0o600 });
  await assert.rejects(host.snapshotData(project.id, release, false), /not approved/);
  await assert.rejects(host.snapshotData(project.id, 'r-' + 'b'.repeat(32), true), /changed/);
  const result = await host.snapshotData(project.id, release, true);
  assert.equal(result.integrity, 'byte-verified');
  assert.equal(result.databaseConsistency, 'not-checked');
  assert.equal(result.files, 2);
  const folder = path.join(root, 'snapshots', result.snapshot);
  const manifest = JSON.parse(readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  assert.equal(manifest.release, release);
  assert.deepEqual(manifest.directories, ['state', 'uploads']);
  assert.deepEqual(
    manifest.files.map((file) => file.path),
    ['state/app.db', 'state/app.db-wal'],
  );
  assert.equal(readFileSync(path.join(folder, 'data/state/app.db-wal'), 'utf8'), 'fixture wal');
  assert.deepEqual(commands, []);
  assert.equal(host.listSnapshots(project.id)[0].integrity, 'not-checked');
  assert.equal(host.verifySnapshot(project.id, result.snapshot).integrity, 'byte-verified');
  const other = projects.create('Other project');
  assert.deepEqual(host.listSnapshots(other.id), []);
  assert.throws(() => host.verifySnapshot(other.id, result.snapshot), /another project/);
  await assert.rejects(host.stageSnapshot(project.id, result.snapshot, false), /not approved/);
  const restored = await host.stageSnapshot(project.id, result.snapshot, true);
  assert.equal(restored.restoredLive, false);
  assert.equal(
    readFileSync(
      path.join(root, 'snapshots', 'restores', restored.staging, 'state/app.db'),
      'utf8',
    ),
    'fixture database',
  );
  writeFileSync(path.join(folder, 'data/state/app.db'), 'changed contents');
  assert.throws(() => host.verifySnapshot(project.id, result.snapshot), /digest mismatch/);
  assert.equal(readFileSync(path.join(data, 'state/app.db'), 'utf8'), 'fixture database');
  await host.start(project.id, true);
  await assert.rejects(host.snapshotData(project.id, release, true), /stopped/);
  await host.stop(project.id, true);
});

test('real SQLite WAL transaction survives detached Python snapshot and staging', async (t) => {
  const { host, projects, stage, projectRoot, root, commands } = fixture(t);
  const project = projects.create('Python SQLite snapshot');
  const release = stage(project, null, 'a');
  await host.provision(project.id, release, [], true);
  const seed = path.join(root, 'seed.sqlite');
  const db = new DatabaseSync(seed);
  const suffixes = ['', '-wal', '-shm'];
  const live = path.join(projectRoot, project.id, 'data/db/app.db');
  try {
    db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
    db.exec('CREATE TABLE records (id INTEGER PRIMARY KEY); INSERT INTO records VALUES (1)');
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const base = readFileSync(seed);
    db.exec('INSERT INTO records VALUES (2)');
    assert.deepEqual(readFileSync(seed), base);
    assert.ok(readFileSync(seed + '-wal').length > 32);
    // Stable synthetic fixture: no concurrent writer, then close the seed.
    // The project runtime remains stopped throughout capture.
    for (const suffix of suffixes)
      writeFileSync(live + suffix, readFileSync(seed + suffix), { mode: 0o600 });
  } finally {
    db.close();
  }
  const original = suffixes.map((suffix) => readFileSync(live + suffix));
  const snapshot = await host.snapshotData(project.id, release, true);
  assert.equal(snapshot.files, 3);
  assert.equal(host.verifySnapshot(project.id, snapshot.snapshot).integrity, 'byte-verified');
  const restored = await host.stageSnapshot(project.id, snapshot.snapshot, true);
  const database = path.join(root, 'snapshots', 'restores', restored.staging, 'db/app.db');
  for (const [index, suffix] of suffixes.entries())
    assert.deepEqual(readFileSync(database + suffix), original[index]);
  // SQLite may recover or update its detached sidecars; never open the live
  // project data or original snapshot for this query.
  const recovered = new DatabaseSync(database, { readOnly: true });
  try {
    assert.equal(recovered.prepare('PRAGMA integrity_check(1)').get().integrity_check, 'ok');
    assert.deepEqual(
      recovered
        .prepare('SELECT id FROM records ORDER BY id')
        .all()
        .map((row) => row.id),
      [1, 2],
    );
  } finally {
    recovered.close();
  }
  for (const [index, suffix] of suffixes.entries())
    assert.deepEqual(readFileSync(live + suffix), original[index]);
  assert.equal(host.verifySnapshot(project.id, snapshot.snapshot).integrity, 'byte-verified');
  assert.deepEqual(commands, []);
});
