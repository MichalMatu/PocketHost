import assert from 'node:assert/strict';
import {
  existsSync,
  closeSync,
  constants,
  openSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { spawn, spawnSync } from 'node:child_process';
import { readRunitRegistry } from '../../src/modules/host/termux-runit-registry.ts';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { inspectProvisionedPythonArchive } from '../../src/modules/host/python-archive-preflight.ts';
import {
  deleteReviewedArchive,
  inspectArchiveDeletion,
} from '../../src/modules/host/hosting-archive-deletion.ts';
import { restoreProvisionedPythonArchive } from '../../src/modules/host/python-archive-restore.ts';
import {
  inspectDraftArchive,
  restoreDraftArchive,
} from '../../src/modules/host/hosting-draft-restore.ts';
import { PythonRunitUnit } from '../../src/modules/host/python-runit-unit.ts';
import {
  PythonProjectRuntime,
  PYTHON_FIRST_PORT,
} from '../../src/modules/host/python-project-runtime.ts';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';
import { preparePythonProjectData } from '../../src/modules/host/python-project-data.ts';
import {
  observedTicks,
  pollOwnedNode,
  readUnitStatusAsync,
} from '../../src/modules/host/node-runit-probes.ts';

function fixture(t, realSupervisor = false) {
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
  const supervisors = new Map();
  const retirementCalls = [];
  let refuseRetirement = false;
  const attachSupervisor = (id) => {
    const fds = [];
    for (const folder of ['supervise', 'log/supervise']) {
      const dir = path.join(serviceRoot, id, folder);
      mkdirSync(dir, { mode: 0o700 });
      const fifo = path.join(dir, 'ok');
      const result = spawnSync('mkfifo', [fifo]);
      assert.equal(result.status, 0);
      fds.push(openSync(fifo, constants.O_RDWR | constants.O_NONBLOCK));
    }
    supervisors.set(id, fds);
  };
  t.after(() => {
    for (const fds of supervisors.values()) for (const fd of fds) closeSync(fd);
  });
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
    ...(realSupervisor
      ? {}
      : {
          retirementRun: async (_command, args) => {
            retirementCalls.push(args);
            if (refuseRetirement) return { exit: 1, output: '' };
            const id = path.basename(path.dirname(args.at(-1)));
            for (const fd of supervisors.get(id)) closeSync(fd);
            supervisors.delete(id);
            return { exit: 0, output: '' };
          },
        }),
    lifecycleEffects: {
      status: realSupervisor
        ? readUnitStatusAsync
        : async (folder) => (running.has(path.basename(folder)) ? 'run: fixture' : 'down: fixture'),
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
  return {
    host,
    projects,
    stage,
    commands,
    projectRoot,
    serviceRoot,
    root,
    registerFile,
    attachSupervisor,
    retirementCalls,
    refuseRetirement: () => (refuseRetirement = true),
  };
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
  await assert.rejects(host.select(a.id, v1, true, false, v1), /selection changed/);
  assert.equal((await host.select(a.id, v1, true, false, v2)).activeRelease, v1);
  assert.equal((await host.select(a.id, v2, true)).activeRelease, v2);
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

test('archives settled failed venv preparation without deleting it or starting a runtime', (t) => {
  const { host, projects, stage, commands, projectRoot, serviceRoot, root, registerFile } =
    fixture(t);
  const a = projects.create('Failed preparation');
  const release = stage(a, null, 'a', undefined, false);
  const folder = path.join(projectRoot, a.id, 'releases', release);
  const venv = path.join(folder, 'venv');
  mkdirSync(venv, { mode: 0o700 });
  writeFileSync(path.join(venv, 'partial.txt'), 'retained', { mode: 0o600 });
  const marker = path.join(folder, '.python-prepare-session.jsonl');
  const scratch = path.join(folder, '.python-frontend-build');
  const archive = () => host.archiveUnprovisioned(a.id, a.name, a.createdAt, true, release);
  writeFileSync(marker, '', { mode: 0o600 });
  assert.throws(archive, /untouched source/);
  unlinkSync(marker);
  mkdirSync(scratch, { mode: 0o700 });
  assert.throws(archive, /untouched source/);
  rmSync(scratch, { recursive: true });
  assert.deepEqual(archive(), { archived: a.id });
  assert.deepEqual(projects.list(), []);
  const retained = path.join(projectRoot, '.retired', a.id, 'releases', release, 'venv');
  assert.equal(readFileSync(path.join(retained, 'partial.txt'), 'utf8'), 'retained');
  const options = {
    kind: 'python',
    root: projectRoot,
    serviceRoot,
    logRoot: path.join(root, 'logs'),
    registerFile,
    pythonContainer: 'pockethost-python-qa',
  };
  const reviewed = inspectDraftArchive(options, a.id);
  assert.equal(inspectArchiveDeletion(options, a.id).state, 'reviewed-retained');
  assert.deepEqual(
    restoreDraftArchive(options, a.id, { approved: true, expectedRevision: reviewed.revision }),
    { restored: a.id, state: 'not-provisioned' },
  );
  assert.equal(readFileSync(path.join(venv, 'partial.txt'), 'utf8'), 'retained');
  assert.equal(
    projects.inspectRelease(a.id, release, options.pythonContainer).preparation,
    'unknown',
  );
  assert.deepEqual(commands, []);
  assert.equal(existsSync(path.join(serviceRoot, a.id)), false);
});

test('stopped Python archive retains project, SQLite sidecars, unit and logs; releases only its port', async (t) => {
  const {
    host,
    projects,
    stage,
    projectRoot,
    serviceRoot,
    root,
    registerFile,
    attachSupervisor,
    retirementCalls,
    commands,
  } = fixture(t);
  const a = projects.create('Retire fixture');
  const b = projects.create('Keep fixture');
  const first = stage(a, null, 'a');
  const other = stage(b, null, 'b');
  await host.provision(a.id, first, [], true);
  await host.provision(b.id, other, [], true);
  await host.start(a.id, true);
  const archive = (active = first, candidate = first) =>
    host.archiveProvisioned(a.id, a.name, a.createdAt, true, candidate, active);
  await assert.rejects(archive(), /stopped/);
  await host.stop(a.id, true);
  const next = stage(a, first, 'c', undefined, false);
  await assert.rejects(archive(), /exact/);
  await assert.rejects(archive(next, next), /exact/);
  const data = path.join(projectRoot, a.id, 'data/db');
  for (const name of ['app.db', 'app.db-wal', 'app.db-shm'])
    writeFileSync(path.join(data, name), name, { mode: 0o600 });
  writeFileSync(path.join(root, 'logs', a.id, 'current'), 'retained log');
  attachSupervisor(a.id);
  const marker = path.join(projectRoot, a.id, 'releases', next, '.python-prepare-session.jsonl');
  writeFileSync(marker, '', { mode: 0o600 });
  await assert.rejects(archive(first, next), /reconciliation/);
  unlinkSync(marker);
  assert.deepEqual(retirementCalls, []);
  const retained = path.join(projectRoot, '.retired', a.id);
  assert.deepEqual(await archive(first, next), { archived: a.id });
  assert.equal(existsSync(path.join(projectRoot, a.id)), false);
  assert.equal(existsSync(path.join(serviceRoot, a.id)), false);
  assert.equal(existsSync(path.join(root, 'logs', a.id)), false);
  for (const name of ['app.db', 'app.db-wal', 'app.db-shm'])
    assert.equal(readFileSync(path.join(retained, 'project/data/db', name), 'utf8'), name);
  assert.equal(readFileSync(path.join(retained, 'logs/current'), 'utf8'), 'retained log');
  assert.equal(existsSync(path.join(retained, 'project/releases', next, 'source/server.py')), true);
  assert.equal(existsSync(path.join(retained, 'unit/python-launch.json')), true);
  assert.deepEqual(
    readRunitRegistry(registerFile).map((entry) => entry.name),
    [b.id],
  );
  assert.deepEqual(retirementCalls, [['-w', '20', 'exit', path.join(retained, 'unit')]]);
  assert.deepEqual(commands, [
    ['once', a.id],
    ['stop', a.id],
  ]);
  const preflight = () =>
    inspectProvisionedPythonArchive(
      {
        root: projectRoot,
        serviceRoot,
        logRoot: path.join(root, 'logs'),
        registerFile,
        container: 'pockethost-python-qa',
      },
      a.id,
    );
  const attested = preflight();
  assert.equal(attested.state, 'attested-retained');
  assert.equal(attested.activeRelease, first);
  assert.equal(attested.candidateRelease, next);
  assert.equal(attested.dataFiles, 3);
  assert.equal(attested.portReserved, false);
  assert.equal(existsSync(path.join(projectRoot, a.id)), false);
  assert.throws(() => new PythonProjectHost(projectRoot, a.id).create('Denied'), /read-only/);
  const source = path.join(retained, 'project/releases', next, 'source/server.py');
  const bytes = readFileSync(source);
  writeFileSync(source, 'tampered');
  assert.throws(preflight, /digest|source/i);
  writeFileSync(source, bytes);
  const c = projects.create('Reuse port fixture');
  const third = stage(c, null, 'd');
  assert.equal((await host.provision(c.id, third, [], true)).port, PYTHON_FIRST_PORT);
  assert.equal(preflight().portReserved, true);
  assert.equal((await host.status(b.id)).port, PYTHON_FIRST_PORT + 1);
});

test('unverified Python supervisor exit retains project, reservation, registry and recovery intent', async (t) => {
  const {
    host,
    projects,
    stage,
    projectRoot,
    root,
    registerFile,
    attachSupervisor,
    retirementCalls,
    refuseRetirement,
  } = fixture(t);
  const a = projects.create('Incomplete retirement fixture');
  const release = stage(a, null, 'a');
  await host.provision(a.id, release, [], true);
  const archive = () => host.archiveProvisioned(a.id, a.name, a.createdAt, true, release, release);
  await assert.rejects(archive(), /supervise|ENOENT/);
  assert.equal(existsSync(path.join(projectRoot, '.retired', a.id)), false);
  attachSupervisor(a.id);
  refuseRetirement();
  await assert.rejects(archive(), /exit refused/);
  assert.equal((await host.status(a.id)).state, 'unknown');
  assert.equal(existsSync(path.join(projectRoot, a.id)), true);
  assert.equal(existsSync(path.join(root, 'logs', a.id)), true);
  assert.equal(
    readRunitRegistry(registerFile).some((entry) => entry.name === a.id),
    true,
  );
  const retained = path.join(projectRoot, '.retired', a.id);
  assert.equal(existsSync(path.join(retained, 'retirement.json')), true);
  assert.equal(existsSync(path.join(retained, 'complete.json')), false);
  await assert.rejects(archive(), /reconciliation/);
  await assert.rejects(host.start(a.id, true), /reconciliation/);
  assert.throws(() => stage(a, release, 'b'), /reconciliation/);
  assert.equal(retirementCalls.length, 1);
  const b = projects.create('Another fixture');
  const next = stage(b, null, 'b');
  assert.equal((await host.provision(b.id, next, [], true)).port, PYTHON_FIRST_PORT + 1);
});

// A real runsv on an isolated, down-marked test unit; never the A8 service tree.
const runsv = '/data/data/com.termux/files/usr/bin/runsv';
test(
  'A8 isolated runit detaches the stopped unit and exits its real logger',
  { skip: !existsSync(runsv) },
  async (t) => {
    const { host, projects, stage, serviceRoot, projectRoot, root } = fixture(t, true);
    const project = projects.create('Real runit archive fixture');
    const release = stage(project, null, 'a');
    await host.provision(project.id, release, [], true);
    const folder = path.join(serviceRoot, project.id);
    const child = spawn(runsv, [folder], { stdio: 'ignore' });
    let launchError = null;
    child.once('error', (error) => {
      launchError = error;
    });
    try {
      const logger = await pollOwnedNode(
        async (deadline) => {
          if (launchError) throw launchError;
          const status = await readUnitStatusAsync(folder, deadline);
          const match = /^down: .*; run: log: \(pid ([1-9]\d*)\) /.exec(status ?? '');
          if (!match) return null;
          const pid = Number(match[1]);
          const ticks = observedTicks(pid);
          return ticks ? { pid, ticks } : null;
        },
        40,
        10000,
      );
      assert.ok(logger, 'owned fixture logger was not observed');
      assert.deepEqual(
        await host.archiveProvisioned(
          project.id,
          project.name,
          project.createdAt,
          true,
          release,
          release,
        ),
        { archived: project.id },
      );
      const done = await pollOwnedNode(
        async () => (child.exitCode !== null || child.signalCode !== null ? true : null),
        20,
        5000,
      );
      assert.equal(done, true);
      assert.notEqual(observedTicks(logger.pid), logger.ticks);
      const retained = path.join(projectRoot, '.retired', project.id);
      assert.equal(existsSync(path.join(retained, 'logs')), true);
      assert.equal(existsSync(path.join(retained, 'project')), true);
      assert.equal(existsSync(path.join(root, 'logs', project.id)), false);
    } finally {
      if (!launchError && child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
        const done = await pollOwnedNode(
          async () => (child.exitCode !== null || child.signalCode !== null ? true : null),
          20,
          5000,
        );
        assert.equal(done, true, 'isolated fixture runsv did not exit');
      }
    }
  },
);

for (const deleting of [false, true])
  test(
    deleting
      ? 'provisioned Python deletion preserves independent backup'
      : 'provisioned Python archive restores the same stopped runtime and data without initialization',
    async (t) => {
      const {
        host,
        projects,
        stage,
        projectRoot,
        serviceRoot,
        root,
        registerFile,
        attachSupervisor,
        commands,
      } = fixture(t);
      const a = projects.create('Restore fixture');
      const release = stage(a, null, 'a');
      await host.provision(a.id, release, [], true);
      await host.start(a.id, true);
      await host.stop(a.id, true);
      const file = path.join(projectRoot, a.id, 'data/db/app.db');
      writeFileSync(file, 'fixture-data', { mode: 0o600 });
      const logRoot = path.join(root, 'logs');
      writeFileSync(path.join(logRoot, a.id, 'current'), 'fixture-log');
      attachSupervisor(a.id);
      await host.archiveProvisioned(a.id, a.name, a.createdAt, true, release, release);
      const options = {
        root: projectRoot,
        serviceRoot,
        logRoot,
        registerFile,
        container: 'pockethost-python-qa',
        units: new PythonRunitUnit(
          serviceRoot,
          logRoot,
          new TermuxServiceAdmin(serviceRoot, registerFile),
        ),
        free: async () => true,
        status: async () => 'down: fixture',
      };
      const deletion = inspectArchiveDeletion(
        { ...options, kind: 'python', pythonContainer: options.container },
        a.id,
      );
      assert.deepEqual(
        deletion.scopes.map((item) => item.scope),
        ['archive'],
      );
      assert.equal(deletion.state, 'reviewed-retained');
      if (deleting) {
        const backup = path.join(root, 'independent.snapshot');
        writeFileSync(backup, 'backup', { mode: 0o600 });
        assert.deepEqual(
          deleteReviewedArchive(
            { ...options, kind: 'python', pythonContainer: options.container },
            a.id,
            {
              approved: true,
              name: a.name,
              expectedRevision: deletion.revision,
            },
          ),
          { deleted: a.id, revision: deletion.revision },
        );
        assert.equal(existsSync(path.join(projectRoot, '.retired', a.id)), false);
        assert.equal(readFileSync(backup, 'utf8'), 'backup');
        assert.deepEqual(commands, [
          ['once', a.id],
          ['stop', a.id],
        ]);
        return;
      }
      const review = inspectProvisionedPythonArchive(options, a.id);
      await assert.rejects(
        restoreProvisionedPythonArchive(options, a.id, {
          approved: true,
          expectedRevision: 'stale',
        }),
        /approval changed/,
      );
      const approval = { approved: true, expectedRevision: review.revision };
      const blocked = { ...options, free: async () => false };
      await assert.rejects(
        restoreProvisionedPythonArchive(blocked, a.id, approval),
        /port or catalog/,
      );
      const result = await restoreProvisionedPythonArchive(options, a.id, approval);
      assert.equal(result.state, 'stopped');
      const restored = await host.status(a.id);
      assert.equal(restored.state, 'stopped');
      assert.equal(restored.activeRelease, release);
      assert.equal(restored.lastGoodRelease, release);
      assert.equal(restored.port, PYTHON_FIRST_PORT);
      assert.equal(readFileSync(file, 'utf8'), 'fixture-data');
      assert.equal(readFileSync(path.join(logRoot, a.id, 'current'), 'utf8'), 'fixture-log');
      assert.equal(existsSync(path.join(projectRoot, '.retired', a.id)), false);
      assert.deepEqual(commands, [
        ['once', a.id],
        ['stop', a.id],
      ]);
    },
  );
