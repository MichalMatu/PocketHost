import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { createServer, get } from 'node:http';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BACKUP_EXPORT_FOLDER,
  BACKUP_EXPORT_NAME,
  backupFileSha256,
  exportNodeResticSnapshot,
} from '../../src/modules/host/node-backup-export.ts';
import { executeFixed } from '../../src/modules/host/termux-admin.ts';
import { NodeProjectBackupHost } from '../../src/modules/host/node-project-backup-host.ts';
import { TermuxFileRoots } from '../../src/modules/host/termux-file-roots.ts';
import { runNodeBackupAction } from '../../apps/admin/plugins/node-backup-action.ts';
import { termuxAdminApi } from '../../apps/admin/plugins/termux-admin-api.ts';
import { upstreamTimeoutMs } from '../../src/modules/host/lan-gateway.mjs';

const BIN = '/data/data/com.termux/files/usr/bin/';
const native = existsSync(BIN + 'restic') && existsSync(BIN + 'tar') && existsSync(BIN + 'mv');
const snapshot = 'a'.repeat(64);

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-backup-export-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const state = path.join(home, 'node-restic');
  const repository = path.join(state, 'repo');
  const passwordFile = path.join(state, 'password');
  const exportRoot = path.join(home, BACKUP_EXPORT_FOLDER);
  const sourceRoot = path.join(home, 'private-node');
  mkdirSync(state, { mode: 0o700 });
  mkdirSync(sourceRoot, { mode: 0o700 });
  writeFileSync(passwordFile, randomBytes(48).toString('hex'), { mode: 0o600 });
  const options = { repository, passwordFile, exportRoot, sourceRoot, snapshot };
  const command = (binary, args) =>
    executeFixed(BIN + binary, args, {
      timeout: 120000,
      maxBuffer: 192000,
      outputLimit: 170000,
      cwd: home,
      env: {
        ...process.env,
        RESTIC_PASSWORD: undefined,
        RESTIC_PASSWORD_COMMAND: undefined,
        RESTIC_REPOSITORY: undefined,
        RESTIC_PASSWORD_FILE: passwordFile,
      },
    });
  const restic = (repo, args) => command('restic', ['-r', repo, ...args]);
  return { home, state, options, command, restic };
}

async function download(t, fileRoots, relative) {
  let middleware;
  termuxAdminApi({ fileRoots }).configureServer({
    middlewares: {
      use(_route, callback) {
        middleware = callback;
      },
    },
  });
  const server = createServer((req, res) => void middleware(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return new Promise((resolve, reject) => {
    const req = get(
      {
        hostname: '127.0.0.1',
        port: server.address().port,
        path: '/?mode=backup-download&path=' + encodeURIComponent(relative),
        headers: { Host: '127.0.0.1:8787' },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            bytes: Buffer.concat(chunks),
          }),
        );
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('Fixture download timeout')));
  });
}

test('2A rejects unapproved, invalid, foreign, linked and insufficient-space exports before writes', async (t) => {
  const { home, options, state } = fixture(t);
  const host = new NodeProjectBackupHost(options.sourceRoot, state, options.exportRoot);
  await assert.rejects(host.exportSnapshot(snapshot, false), /approval/);
  await assert.rejects(host.exportSnapshot('../escape', true), /Invalid/);
  writeFileSync(path.join(options.sourceRoot, '.node-ports.lock'), 'fixture');
  await assert.rejects(host.exportSnapshot(snapshot, true), /EEXIST/);
  const fake = async () => {
    throw Error('Native command must not run');
  };
  mkdirSync(options.repository, { mode: 0o700 });
  writeFileSync(path.join(options.repository, 'config'), 'fixture', { mode: 0o600 });
  await assert.rejects(
    exportNodeResticSnapshot({ ...options, run: fake, freeBytes: () => 0 }),
    /Insufficient/,
  );
  symlinkSync(options.passwordFile, path.join(options.repository, 'linked'));
  await assert.rejects(exportNodeResticSnapshot({ ...options, run: fake }), /Unverified/);
  assert.equal(existsSync(options.exportRoot), false);
  assert.equal(existsSync(path.join(state, 'export-staging')), false);
  assert.equal(readFileSync(path.join(options.sourceRoot, '.node-ports.lock'), 'utf8'), 'fixture');
  assert.equal(readdirSync(home).length, 2);
});

test('2A owner action requires exact explicit snapshot approval and returns bounded receipt', async () => {
  const calls = [];
  const host = {
    exportSnapshot(id, approved) {
      calls.push({ id, approved });
      return {
        name: 'fixture.tar',
        bytes: 42,
        sha256: 'b'.repeat(64),
        snapshot: id,
        copiedSnapshot: 'c'.repeat(64),
      };
    },
  };
  for (const body of [
    null,
    {},
    { approved: false, snapshot },
    { approved: true, snapshot: '../x' },
    { approved: true, snapshot, destination: '/tmp' },
  ])
    await assert.rejects(runNodeBackupAction(host, 'export', body), /authorization/);
  assert.equal(calls.length, 0);
  assert.equal(
    (await runNodeBackupAction(host, 'export', { approved: true, snapshot })).backupExported,
    true,
  );
  assert.deepEqual(calls, [{ id: snapshot, approved: true }]);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/backup/export', 'POST'), 610000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/backup/other', 'POST'), 30000);
});

test(
  '2A native Restic archive restores synthetic bytes and streams above the existing 2 MiB limit',
  { skip: !native },
  async (t) => {
    const { home, state, options, command, restic } = fixture(t);
    const data = randomBytes(3 * 1024 * 1024);
    writeFileSync(path.join(options.sourceRoot, 'fixture.bin'), data);
    await restic(options.repository, ['init']);
    await restic(options.repository, [
      'backup',
      '--tag',
      'pockethost-node',
      '--',
      path.basename(options.sourceRoot),
    ]);
    const original = JSON.parse(
      (await restic(options.repository, ['snapshots', '--json'])).output,
    )[0];
    const receipt = await exportNodeResticSnapshot({ ...options, snapshot: original.id });
    assert.equal(receipt.snapshot, original.id);
    assert.match(receipt.name, BACKUP_EXPORT_NAME);
    assert.ok(receipt.bytes > 2 * 1024 * 1024);
    assert.ok(receipt.name.endsWith('-' + receipt.sha256 + '.tar'));
    const archive = path.join(options.exportRoot, receipt.name);
    assert.equal(await backupFileSha256(archive), receipt.sha256);
    assert.deepEqual(readdirSync(options.exportRoot), [receipt.name]);
    assert.deepEqual(readdirSync(path.join(state, 'export-staging')), []);
    const extracted = path.join(home, 'extracted');
    mkdirSync(extracted, { mode: 0o700 });
    await command('tar', ['-xf', archive, '-C', extracted]);
    assert.deepEqual(readdirSync(extracted).sort(), ['manifest.json', 'repo']);
    const manifest = JSON.parse(readFileSync(path.join(extracted, 'manifest.json'), 'utf8'));
    assert.equal(manifest.scope, 'pockethost-node');
    assert.equal(manifest.tree, original.tree);
    assert.equal(manifest.copiedSnapshot, receipt.copiedSnapshot);
    for (const entry of manifest.files)
      assert.equal(
        await backupFileSha256(path.join(extracted, 'repo', entry.relative)),
        entry.sha256,
      );
    await restic(path.join(extracted, 'repo'), ['check', '--read-data']);
    const restore = path.join(home, 'restore');
    await restic(path.join(extracted, 'repo'), [
      'restore',
      receipt.copiedSnapshot,
      '--target',
      restore,
    ]);
    const recovered = path.join(restore, path.basename(options.sourceRoot), 'fixture.bin');
    assert.deepEqual(readFileSync(recovered), data);
    const files = new TermuxFileRoots({ home, prefix: home, shared: home });
    const relative = BACKUP_EXPORT_FOLDER + '/' + receipt.name;
    assert.throws(() => files.export('home', relative), /Transfer limit/);
    const streamed = await download(t, files, relative);
    assert.equal(streamed.status, 200);
    assert.equal(
      streamed.headers['content-disposition'],
      'attachment; filename="' + receipt.name + '"',
    );
    assert.equal(Number(streamed.headers['content-length']), receipt.bytes);
    assert.deepEqual(streamed.bytes, readFileSync(archive));
    assert.equal((await download(t, files, '../password')).status, 409);
    chmodSync(archive, 0o644);
    assert.throws(() => files.openBackupArchive(relative), /Unverified/);
    chmodSync(archive, 0o600);
    const bytes = readFileSync(archive);
    bytes[1024] ^= 1;
    writeFileSync(archive, bytes);
    assert.notEqual(await backupFileSha256(archive), receipt.sha256);
    const after = JSON.parse((await restic(options.repository, ['snapshots', '--json'])).output);
    assert.deepEqual(
      after.map((item) => item.id),
      [original.id],
    );
  },
);

test('2A partial archive failure does not publish an artifact', { skip: !native }, async (t) => {
  const { state, options, restic } = fixture(t);
  writeFileSync(path.join(options.sourceRoot, 'fixture.txt'), 'synthetic');
  await restic(options.repository, ['init']);
  await restic(options.repository, [
    'backup',
    '--tag',
    'pockethost-node',
    '--',
    path.basename(options.sourceRoot),
  ]);
  const original = JSON.parse(
    (await restic(options.repository, ['snapshots', '--json'])).output,
  )[0];
  const run = async (binary, args, opts) => {
    if (binary === BIN + 'tar' && args[0] === '-cf') {
      writeFileSync(args[1], 'incomplete');
      throw new Error('injected partial write');
    }
    return executeFixed(binary, args, opts);
  };
  await assert.rejects(
    exportNodeResticSnapshot({ ...options, snapshot: original.id, run }),
    /partial write/,
  );
  assert.equal(existsSync(options.exportRoot), false);
  assert.deepEqual(readdirSync(path.join(state, 'export-staging')), []);
});

test('2A atomic publication preserves a colliding destination', { skip: !native }, async (t) => {
  const { state, options, restic } = fixture(t);
  writeFileSync(path.join(options.sourceRoot, 'fixture.txt'), 'synthetic');
  await restic(options.repository, ['init']);
  await restic(options.repository, [
    'backup',
    '--tag',
    'pockethost-node',
    '--',
    path.basename(options.sourceRoot),
  ]);
  const original = JSON.parse(
    (await restic(options.repository, ['snapshots', '--json'])).output,
  )[0];
  let existing;
  const run = async (binary, args, opts) => {
    if (binary === BIN + 'mv') {
      assert.deepEqual(args.slice(0, 3), ['--no-clobber', '--no-target-directory', '--no-copy']);
      existing = args[4];
      writeFileSync(existing, 'existing fixture', { flag: 'wx', mode: 0o600 });
    }
    return executeFixed(binary, args, opts);
  };
  await assert.rejects(
    exportNodeResticSnapshot({ ...options, snapshot: original.id, run }),
    /publication refused/,
  );
  assert.equal(readFileSync(existing, 'utf8'), 'existing fixture');
  assert.deepEqual(readdirSync(options.exportRoot), [path.basename(existing)]);
  assert.deepEqual(readdirSync(path.join(state, 'export-staging')), []);
});

test('Node deletion requires explicit approval and an exact owned snapshot', async (t) => {
  const { options, state } = fixture(t);
  const host = new NodeProjectBackupHost(options.sourceRoot, state, options.exportRoot);
  const refuse = async () => {
    throw Error('Native command must not run');
  };
  await assert.rejects(host.deleteSnapshot(snapshot, false, refuse), /approval/);
  await assert.rejects(host.deleteSnapshot('../invalid', true, refuse), /Invalid/);
  writeFileSync(path.join(options.sourceRoot, '.node-ports.lock'), 'fixture');
  await assert.rejects(host.deleteSnapshot(snapshot, true, refuse), /EEXIST/);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/backup/delete', 'POST'), 690000);
});

test(
  'native explicit deletion prunes only the chosen synthetic Node snapshot',
  { skip: !native },
  async (t) => {
    const { state, options, restic } = fixture(t);
    const host = new NodeProjectBackupHost(options.sourceRoot, state, options.exportRoot);
    await restic(options.repository, ['init']);
    const file = path.join(options.sourceRoot, 'fixture.txt');
    writeFileSync(file, 'first');
    await restic(options.repository, [
      'backup',
      '--tag',
      'pockethost-node',
      '--',
      path.basename(options.sourceRoot),
    ]);
    const first = (await host.snapshots())[0];
    writeFileSync(file, 'second');
    await restic(options.repository, [
      'backup',
      '--tag',
      'pockethost-node',
      '--',
      path.basename(options.sourceRoot),
    ]);
    const before = await host.snapshots();
    assert.equal(before.length, 2);
    const other = before.find((item) => item.id !== first.id);
    await assert.rejects(host.deleteSnapshot('f'.repeat(64), true), /Unknown/);
    const archive = await host.exportSnapshot(first.id, true);
    const result = await runNodeBackupAction(host, 'delete', {
      approved: true,
      snapshot: first.id,
    });
    assert.deepEqual(result, { snapshotDeleted: true, snapshot: first.id });
    assert.deepEqual(
      (await host.snapshots()).map((item) => item.id),
      [other.id],
    );
    assert.equal(
      await backupFileSha256(path.join(options.exportRoot, archive.name)),
      archive.sha256,
    );
    await host.check();
    assert.equal(readFileSync(file, 'utf8'), 'second');
    assert.equal(existsSync(path.join(options.sourceRoot, '.node-ports.lock')), false);
  },
);
