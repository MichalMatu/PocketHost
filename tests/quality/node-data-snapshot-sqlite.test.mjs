import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeProjectDataSnapshots } from '../../src/modules/host/node-project-data-snapshot.ts';
import { NodeProjectDataScope } from '../../src/modules/host/node-project-data-scope.ts';
import { verifyDetachedSqlite } from '../../src/modules/host/node-data-snapshot-sqlite.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-checked-snapshot-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projects = path.join(home, 'projects');
  const source = path.join(home, 'data');
  const archive = path.join(home, 'snapshots');
  const project = new NodeProjectHost(projects).create('Checked SQLite fixture');
  const folder = path.join(source, project.id);
  mkdirSync(path.join(folder, 'db'), { recursive: true, mode: 0o700 });
  const database = path.join(folder, 'db', 'app.sqlite');
  const host = new NodeProjectDataSnapshots(projects, source, archive);
  return { projects, source, archive, project, folder, database, host };
}

function databaseFile(filename, wal = false) {
  writeFileSync(filename, '', { mode: 0o600 });
  const db = new DatabaseSync(filename);
  try {
    if (wal) db.exec('PRAGMA journal_mode=WAL');
    db.exec('CREATE TABLE sample(x); INSERT INTO sample VALUES (42)');
  } finally {
    db.close();
  }
}

test('checked capture verifies rollback and checkpointed WAL SQLite copies without live changes', (t) => {
  const { project, folder, database, archive, host } = fixture(t);
  databaseFile(database);
  const wal = path.join(folder, 'db', 'second.sqlite');
  databaseFile(wal, true);
  mkdirSync(path.join(folder, 'uploads'), { mode: 0o700 });
  writeFileSync(path.join(folder, 'uploads', 'sample.bin'), 'payload', { mode: 0o600 });
  const before = [readFileSync(database), readFileSync(wal)];
  const result = host.createChecked(project.id, true, () => true);
  assert.equal(result.files, 3);
  assert.equal(host.verifySnapshot(project.id, result.snapshot).integrity, 'verified');
  assert.deepEqual(readFileSync(database), before[0]);
  assert.deepEqual(readFileSync(wal), before[1]);
  assert.deepEqual(readdirSync(path.join(folder, 'db')).sort(), ['app.sqlite', 'second.sqlite']);
  assert.deepEqual(
    readFileSync(path.join(archive, result.snapshot, 'data', project.id, 'db', 'app.sqlite')),
    before[0],
  );
});

test('checked capture refuses corrupt databases, unknown formats and SQLite sidecars', (t) => {
  const { project, database, archive, host } = fixture(t);
  writeFileSync(database, 'not SQLite', { mode: 0o600 });
  assert.throws(() => host.createChecked(project.id, true, () => true), /integrity check/);
  assert.deepEqual(readdirSync(archive), []);
  rmSync(database);
  databaseFile(database);
  for (const suffix of ['-wal', '-shm', '-journal', '.other']) {
    const filename = database + suffix;
    writeFileSync(filename, 'unresolved fixture', { mode: 0o600 });
    assert.throws(() => host.createChecked(project.id, true, () => true), /sidecars/);
    assert.deepEqual(readdirSync(archive), []);
    rmSync(filename);
  }
  assert.equal(host.listSnapshots(project.id).length, 0);
});

test('checked capture rejects uninitialized or truncated SQLite files', (t) => {
  const { project, database, archive, host } = fixture(t);
  databaseFile(database);
  const valid = readFileSync(database);
  for (const invalid of [Buffer.alloc(0), valid.subarray(0, 99)]) {
    writeFileSync(database, invalid);
    assert.throws(() => host.createChecked(project.id, true, () => true), /integrity check/);
    assert.deepEqual(readdirSync(archive), []);
    assert.deepEqual(readFileSync(database), invalid);
  }
  writeFileSync(database, valid);
  assert.equal(host.createChecked(project.id, true, () => true).files, 1);
});

test('checked capture supports files-only data and refuses a lost offline proof before publish', (t) => {
  const { project, folder, archive, host, projects, source } = fixture(t);
  mkdirSync(path.join(folder, 'state'), { mode: 0o700 });
  writeFileSync(path.join(folder, 'state', 'settings.json'), '{}', { mode: 0o600 });
  // An empty DB directory requires no native query.
  verifyDetachedSqlite(new NodeProjectDataScope(projects, source), project.id);
  let observations = 0;
  assert.throws(
    () => host.createChecked(project.id, true, () => ++observations < 3),
    /became active/,
  );
  assert.deepEqual(readdirSync(archive), []);
  assert.equal(host.createChecked(project.id, true, () => true).files, 1);
});
