import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import {
  PythonProjectRuntime,
  PYTHON_FIRST_PORT,
} from '../../src/modules/host/python-project-runtime.ts';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';
import { preparePythonProjectData } from '../../src/modules/host/python-project-data.ts';
import {
  pythonElapsedSeconds,
  readPythonProcessMetrics,
} from '../../src/modules/host/python-process-metrics.ts';
import { observedTicks } from '../../src/modules/host/node-runit-probes.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-project-runtime-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['projects', 'services', 'logs', 'registry'])
    mkdirSync(path.join(root, name), { mode: 0o700 });
  const projectRoot = path.join(root, 'projects');
  const serviceRoot = path.join(root, 'services');
  const registerFile = path.join(root, 'registry/services.json');
  const projects = new PythonProjectHost(projectRoot);
  const admin = new TermuxServiceAdmin(serviceRoot, registerFile);
  const running = new Set();
  const commands = [];
  const proof = { launcher: 123, launcherTicks: '100', pid: 124, startTicks: '101' };
  admin.apply = async (command, id) => {
    commands.push([command, id]);
    const marker = path.join(serviceRoot, id, 'python-session.jsonl');
    if (command === 'once') {
      running.add(id);
      writeFileSync(marker, 'fixture', { mode: 0o600, flag: 'wx' });
    } else {
      running.delete(id);
      unlinkSync(marker);
    }
    return { changed: true, result: { exit: 0 } };
  };
  const host = new PythonProjectRuntime({
    projectRoot,
    snapshotRoot: path.join(root, 'snapshots'),
    serviceRoot,
    logRoot: path.join(root, 'logs'),
    registerFile,
    admin,
    container: 'pockethost-python-qa',
    free: async () => true,
    lifecycleEffects: {
      status: async (folder) =>
        running.has(path.basename(folder)) ? 'run: fixture' : 'down: fixture',
      observe: (_status, marker) =>
        running.has(path.basename(path.dirname(marker))) ? proof : null,
      portFree: async () => true,
      groupAbsent: () => true,
      readiness: async () => true,
      metrics: (current) => ({
        pid: current.pid,
        startTicks: current.startTicks,
        memoryBytes: 32768,
        uptimeSeconds: 12,
      }),
    },
  });
  const stage = (
    project,
    previous,
    revision,
    data = {
      layout: 'environment',
      bindings: [{ environment: 'DB_URL', path: 'db/app.db', format: 'sqlite-url' }],
    },
    prepared = true,
  ) => {
    const result = projects.stage(project.id, previous, {
      repository: 'owner/repo',
      commit: revision.repeat(40),
      directory: '',
      files: { 'server.py': Buffer.from('print("' + revision + '")') },
      runtime: {
        source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
        profile: 'debian12-arm64',
        guestPackages: [],
        entrypointArgs: [],
        initializationArgs: null,
      },
      http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
      data,
      frontend: null,
      environment: {},
    });
    const release = result.candidateRelease;
    if (!prepared) return release;
    const folder = path.join(projectRoot, project.id, 'releases', release);
    mkdirSync(path.join(folder, 'venv'), { mode: 0o700 });
    mkdirSync(path.join(folder, 'venv/bin'), { mode: 0o700 });
    writeFileSync(path.join(folder, 'venv/bin/python'), '', { mode: 0o700 });
    writeFileSync(
      path.join(folder, '.python-venv-prepared.json'),
      JSON.stringify({ profile: 'debian12-arm64', requirementsSha256: null }),
      { mode: 0o600 },
    );
    return release;
  };
  return { host, projects, stage, commands, projectRoot, serviceRoot, root };
}

test('project lifecycle reserves stopped ports, prepares data and tracks verified releases', async (t) => {
  const { host, projects, stage, projectRoot, commands } = fixture(t);
  const a = projects.create('Python first');
  const b = projects.create('Python second');
  const v1 = stage(a, null, 'a');
  const other = stage(b, null, 'b');
  assert.equal((await host.status(a.id)).state, 'not-provisioned');
  assert.equal((await host.status(a.id)).metrics, null);
  const created = await host.provision(a.id, v1, [], true);
  assert.equal(created.port, PYTHON_FIRST_PORT);
  assert.equal(created.state, 'stopped');
  assert.equal(created.metrics, null);
  assert.equal((await host.provision(b.id, other, [], true)).port, PYTHON_FIRST_PORT + 1);
  const database = path.join(projectRoot, a.id, 'data/db/app.db');
  writeFileSync(database, 'fixture data', { mode: 0o600 });
  const started = await host.start(a.id, true);
  assert.equal(started.lastGoodRelease, v1);
  assert.deepEqual(started.metrics, {
    pid: 124,
    startTicks: '101',
    memoryBytes: 32768,
    uptimeSeconds: 12,
  });
  assert.equal((await host.status(b.id)).metrics, null);
  const v2 = stage(a, v1, 'c');
  await assert.rejects(host.select(a.id, v2, true), /stopped/);
  await host.stop(a.id, true);
  await assert.rejects(host.select(a.id, v2, false), /compatibility/);
  assert.equal((await host.select(a.id, v2, true)).activeRelease, v2);
  assert.equal((await host.start(a.id, true)).previousGoodRelease, v1);
  await host.stop(a.id, true);
  assert.equal((await host.rollback(a.id, true)).activeRelease, v1);
  assert.equal((await host.start(a.id, true)).lastGoodRelease, v1);
  assert.equal((await host.restart(a.id, true)).state, 'running');
  await host.stop(a.id, true);
  assert.equal(readFileSync(database, 'utf8'), 'fixture data');
  assert.equal((await host.status(a.id)).port, PYTHON_FIRST_PORT);
  assert.equal(commands.filter(([command]) => command === 'once').length, 4);
});

test('data contract drift does not switch a stopped release', async (t) => {
  const { host, projects, stage } = fixture(t);
  const project = projects.create('Python fixture');
  const v1 = stage(project, null, 'a');
  await host.provision(project.id, v1, [], true);
  const v2 = stage(project, v1, 'b', { layout: 'environment', bindings: [] });
  await assert.rejects(host.select(project.id, v2, true), /data contract changed/);
  assert.equal((await host.status(project.id)).activeRelease, v1);
});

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

test('application target uses exact ready ownership, never a requested or stopped port', async (t) => {
  const { host, projects, stage, commands } = fixture(t);
  const project = projects.create('Python LAN fixture');
  const release = stage(project, null, 'a');
  assert.equal(await host.resolveApplicationPort(PYTHON_FIRST_PORT), null);
  await host.provision(project.id, release, [], true);
  assert.equal(await host.applicationTarget(project.id), null);
  await host.start(project.id, true);
  const expected = { projectId: project.id, port: PYTHON_FIRST_PORT };
  assert.deepEqual(await host.applicationTarget(project.id), expected);
  assert.deepEqual(await host.resolveApplicationPort(PYTHON_FIRST_PORT), expected);
  assert.equal(await host.resolveApplicationPort(PYTHON_FIRST_PORT + 1), null);
  assert.equal(await host.resolveApplicationPort(19300), null);
  await host.stop(project.id, true);
  assert.equal(await host.resolveApplicationPort(PYTHON_FIRST_PORT), null);
  assert.deepEqual(commands, [
    ['once', project.id],
    ['stop', project.id],
  ]);
});

test('empty archive retains identity and refuses source, data, service collisions and active units', async (t) => {
  const { host, projects, stage, commands, projectRoot, serviceRoot } = fixture(t);
  const a = projects.create('Empty fixture');
  const b = projects.create('Retain fixture');
  const c = projects.create('Source fixture');
  const release = stage(c, null, 'a');
  const archive = (project) =>
    host.archiveUnprovisioned(project.id, project.name, project.createdAt, true, null);
  assert.throws(() => archive(c), /unprovisioned/);
  await host.provision(c.id, release, [], true);
  assert.throws(() => archive(c), /unprovisioned/);
  writeFileSync(path.join(projectRoot, b.id, 'data/local.txt'), 'retained');
  assert.throws(() => archive(b), /unprovisioned/);
  mkdirSync(path.join(serviceRoot, a.id));
  assert.throws(() => archive(a), /collision/);
  rmSync(path.join(serviceRoot, a.id), { recursive: true });
  assert.deepEqual(archive(a), { archived: a.id });
  assert.equal(existsSync(path.join(projectRoot, a.id)), false);
  const archived = JSON.parse(
    readFileSync(path.join(projectRoot, '.retired', a.id, '.pockethost-python.json'), 'utf8'),
  );
  assert.equal(archived.id, a.id);
  assert.equal(archived.name, a.name);
  assert.equal(readFileSync(path.join(projectRoot, b.id, 'data/local.txt'), 'utf8'), 'retained');
  assert.equal((await host.status(c.id)).state, 'stopped');
  assert.deepEqual(commands, []);
});

test('Python process metrics never invent clock rate or accept a stale PID start', () => {
  assert.equal(pythonElapsedSeconds('12500', 100, 140.9), 15);
  assert.equal(pythonElapsedSeconds('12500', null, 140.9), null);
  assert.equal(pythonElapsedSeconds('15000', 100, 140.9), null);
  assert.equal(pythonElapsedSeconds('invalid', 100, 140.9), null);
  const ticks = observedTicks(process.pid);
  if (ticks !== null) {
    assert.equal(readPythonProcessMetrics({ pid: process.pid, startTicks: ticks + '0' }), null);
    const value = readPythonProcessMetrics({ pid: process.pid, startTicks: ticks });
    assert.equal(value?.pid, process.pid);
    assert.equal(value?.startTicks, ticks);
    assert.ok(value.memoryBytes === null || value.memoryBytes > 0);
    assert.ok(value.uptimeSeconds === null || value.uptimeSeconds >= 0);
  }
});

test('archives only exact untouched source releases and preserves their files', (t) => {
  const { host, projects, stage, commands, projectRoot } = fixture(t);
  const a = projects.create('Source archive');
  const first = stage(a, null, 'a', undefined, false);
  const second = stage(a, first, 'b', undefined, false);
  const archive = (expected) =>
    host.archiveUnprovisioned(a.id, a.name, a.createdAt, true, expected);
  assert.throws(() => archive(first), /unprovisioned/);
  const root = path.join(projectRoot, a.id);
  const lock = path.join(projectRoot, '.h3-standalone-lifecycle.lock');
  writeFileSync(lock, '', { mode: 0o600 });
  assert.throws(() => archive(second), /operation is in progress/);
  unlinkSync(lock);
  const marker = path.join(root, 'releases', first, '.python-prepare-session.jsonl');
  writeFileSync(marker, '', { mode: 0o600 });
  assert.throws(() => archive(second), /untouched source/);
  unlinkSync(marker);
  assert.deepEqual(archive(second), { archived: a.id });
  assert.deepEqual(projects.list(), []);
  for (const [release, letter] of [
    [first, 'a'],
    [second, 'b'],
  ]) {
    assert.equal(
      readFileSync(
        path.join(projectRoot, '.retired', a.id, 'releases', release, 'source/server.py'),
        'utf8',
      ),
      'print("' + letter + '")',
    );
  }
  assert.deepEqual(commands, []);
});
