import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  existsSync,
  renameSync,
  symlinkSync,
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
import { exportNodeMigration } from '../../src/modules/host/node-migration-export.ts';
import {
  BACKUP_EXPORT_FOLDER,
  backupFileSha256,
} from '../../src/modules/host/node-backup-export.ts';
import { executeFixed } from '../../src/modules/host/termux-admin.ts';
import { withVerifiedMigrationArchive } from '../../src/modules/host/node-migration-archive.ts';
import { restoreNodeMigration } from '../../src/modules/host/node-migration-restore.ts';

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

function exportFixture(t) {
  const input = fixture(t);
  const home = path.dirname(input.roots.projects);
  const state = path.join(home, 'node-restic');
  const exportRoot = path.join(home, BACKUP_EXPORT_FOLDER);
  mkdirSync(state, { mode: 0o700 });
  const passwordFile = path.join(state, 'password');
  writeFileSync(passwordFile, 'synthetic-migration-key-only-0123456789abcdef', { mode: 0o600 });
  const options = {
    roots: input.roots,
    selection: input.selection,
    state,
    exportRoot,
    approved: true,
  };
  const command = async (binary, args) => {
    const result = await executeFixed('/data/data/com.termux/files/usr/bin/' + binary, args, {
      timeout: 120000,
      maxBuffer: 192000,
      outputLimit: 170000,
      env: {
        ...process.env,
        RESTIC_PASSWORD: undefined,
        RESTIC_PASSWORD_COMMAND: undefined,
        RESTIC_REPOSITORY: undefined,
        RESTIC_PASSWORD_FILE: passwordFile,
      },
    });
    assert.equal(result.exit, 0);
    return result.output;
  };
  return { ...input, home, state, exportRoot, passwordFile, options, command };
}

test('migration export rejects missing approval, insufficient space and a missing key', async (t) => {
  const { options, state, exportRoot, passwordFile } = exportFixture(t);
  const run = async () => {
    throw new Error('Native command must not run');
  };
  await assert.rejects(exportNodeMigration({ ...options, run, approved: false }), /approval/);
  await assert.rejects(
    exportNodeMigration({ ...options, run, freeBytes: () => 0 }),
    /Insufficient/,
  );
  rmSync(passwordFile);
  await assert.rejects(exportNodeMigration({ ...options, run }), /ENOENT/);
  assert.deepEqual(readdirSync(state), []);
  assert.equal(existsSync(exportRoot), false);
});

test('native Restic migration archive recovers selected source and standalone SQLite bytes', async (t) => {
  const { options, home, state, exportRoot, database, selection, projects } = exportFixture(t);
  const before = readFileSync(database);
  const receipt = await exportNodeMigration(options);
  assert.match(receipt.name, /^node-migration-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/);
  const archive = path.join(exportRoot, receipt.name);
  assert.equal(await backupFileSha256(archive), receipt.sha256);
  assert.deepEqual(readdirSync(state), ['password']);
  assert.deepEqual(readdirSync(exportRoot), [receipt.name]);
  const stagingRoot = path.join(home, 'node-migration-restores');
  mkdirSync(stagingRoot, { mode: 0o700 });
  const recovery = { roots: options.roots, archive, state, stagingRoot, approved: true };
  await assert.rejects(restoreNodeMigration({ ...recovery, approved: false }), /approval/);
  const invalidListing = async (binary, args, opts) => {
    if (args.includes('restore')) assert.fail('Invalid listing reached native restore');
    if (args.includes('ls')) {
      const header = { struct_type: 'snapshot', id: receipt.snapshot };
      const node = { struct_type: 'node', type: 'symlink', path: '/unexpected' };
      return { exit: 0, output: JSON.stringify(header) + '\n' + JSON.stringify(node) };
    }
    return executeFixed(binary, args, opts);
  };
  await assert.rejects(
    restoreNodeMigration({ ...recovery, run: invalidListing }),
    /Unexpected migration restore member/,
  );
  assert.deepEqual(readdirSync(stagingRoot), []);
  const result = await restoreNodeMigration(recovery);
  assert.equal(result.status, 'staged-not-active');
  assert.equal(result.runtime, 'not-provisioned');
  assert.equal(result.originalProjectId, selection.projectId);
  assert.notEqual(result.projectId, selection.projectId);
  assert.deepEqual(readdirSync(stagingRoot), [path.basename(result.restoredTo)]);
  assert.deepEqual(readdirSync(result.restoredTo).sort(), ['data', 'projects', 'snapshots']);
  const recoveredProjects = new NodeProjectHost(path.join(result.restoredTo, 'projects'));
  assert.deepEqual(
    recoveredProjects.release(result.projectId, result.release).source,
    projects.release(selection.projectId, selection.release).source,
  );
  const recovered = path.join(result.restoredTo, 'data', result.projectId, 'db/app.sqlite');
  assert.deepEqual(readFileSync(recovered), before);
  const db = new DatabaseSync(recovered, { readOnly: true });
  try {
    assert.equal(db.prepare('SELECT x FROM sample').get().x, 42);
  } finally {
    db.close();
  }
  assert.deepEqual(
    readdirSync(path.join(result.restoredTo, 'data', result.projectId, 'uploads/empty')),
    [],
  );
  assert.equal(recoveredProjects.inspect(result.projectId).runtime, 'not-provisioned');
  assert.deepEqual(readdirSync(options.roots.projects), [selection.projectId]);
  assert.deepEqual(readFileSync(database), before);
});

test('migration export removes private job after native command failure', async (t) => {
  const { options, state, exportRoot } = exportFixture(t);
  const run = async () => {
    throw new Error('injected command failure');
  };
  await assert.rejects(exportNodeMigration({ ...options, run }), /injected command failure/);
  assert.deepEqual(readdirSync(state), ['password']);
  assert.equal(existsSync(exportRoot), false);
});

test('migration archive verifier rejects tampering and linked members before consumer', async (t) => {
  const { home, command, exportRoot } = exportFixture(t);
  const staging = path.join(home, 'archive-staging');
  const input = path.join(home, 'archive-input');
  mkdirSync(staging, { mode: 0o700 });
  mkdirSync(exportRoot, { mode: 0o700 });
  mkdirSync(input, { mode: 0o700 });
  mkdirSync(path.join(input, 'repo'), { mode: 0o700 });
  writeFileSync(path.join(input, 'repo/config'), 'fixture', { mode: 0o600 });
  const sha256 = await backupFileSha256(path.join(input, 'repo/config'));
  const manifest = {
    version: 1,
    scope: 'pockethost-node-migration',
    sourceSnapshot: 'a'.repeat(64),
    copiedSnapshot: 'a'.repeat(64),
    tree: 'b'.repeat(64),
    files: [{ relative: 'config', bytes: 7, sha256 }],
  };
  writeFileSync(path.join(input, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 });
  const temp = path.join(exportRoot, 'temp.tar');
  const makeArchive = async () => {
    writeFileSync(temp, '', { flag: 'wx', mode: 0o600 });
    await command('tar', ['-cf', temp, '-C', input, 'repo', 'manifest.json']);
    const hash = await backupFileSha256(temp);
    const name = 'node-migration-00000000-0000-0000-0000-000000000000-' + hash + '.tar';
    const target = path.join(exportRoot, name);
    renameSync(temp, target);
    return target;
  };
  const clean = await makeArchive();
  const proof = await withVerifiedMigrationArchive(clean, staging, async (_repo, proof) => proof);
  assert.equal(proof.snapshot, manifest.copiedSnapshot);
  const refuse = async () => {
    assert.fail('Invalid archive reached consumer');
  };
  const wrongName = path.join(
    exportRoot,
    'node-migration-00000000-0000-0000-0000-000000000000-' + '0'.repeat(64) + '.tar',
  );
  renameSync(clean, wrongName);
  await assert.rejects(withVerifiedMigrationArchive(wrongName, staging, refuse), /SHA-256/);
  writeFileSync(path.join(input, 'repo/config'), 'changed');
  const mismatch = await makeArchive();
  await assert.rejects(withVerifiedMigrationArchive(mismatch, staging, refuse), /integrity/);
  rmSync(path.join(input, 'repo/config'));
  symlinkSync(path.join(input, 'manifest.json'), path.join(input, 'repo/config'));
  const linked = await makeArchive();
  await assert.rejects(withVerifiedMigrationArchive(linked, staging, refuse), /member type/);
  assert.deepEqual(readdirSync(staging), []);
});
