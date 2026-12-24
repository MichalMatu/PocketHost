import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { backupStaticProject } from '../../src/modules/host/site-project-backup.ts';
import { reviewNodeBackupEntries } from '../../src/modules/host/node-project-backup.ts';
import { restoreProjectBackup } from '../../src/modules/host/hosting-project-backup.ts';

test('Static full project backup keeps all releases and verifies isolated staging', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'hosting-project-backup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const projects = path.join(root, 'sites');
  const state = path.join(root, 'project-restic');
  const host = new SiteFleetHost(projects);
  const project = await host.create('Backup fixture');
  await host.deploy(project.id, [{ name: 'index.html', bytes: Buffer.from('old') }]);
  await host.deploy(project.id, [{ name: 'index.html', bytes: Buffer.from('new') }]);
  const source = path.join(projects, project.id);
  const before = host.inspect(project.id);
  const payload = path.join(state, 'payloads', project.id);
  const saved = path.join(root, 'saved');
  const snapshot = 'a'.repeat(64);
  const records = [];
  let restores = 0;
  const run = async (_binary, args) => {
    if (args.includes('init')) {
      mkdirSync(path.join(state, 'repo'), { mode: 0o700 });
      writeFileSync(path.join(state, 'repo/config'), '{}');
    }
    if (args.includes('backup')) {
      cpSync(payload, saved, { recursive: true });
      records.push({
        id: snapshot,
        time: '2026-12-16T00:00:00Z',
        paths: [payload],
        tags: args.filter((arg, index) => args[index - 1] === '--tag'),
      });
    }
    if (args.includes('snapshots')) {
      const tagIndex = args.indexOf('--tag');
      const requiredTags = tagIndex < 0 ? [] : args[tagIndex + 1].split(',');
      const rows = records.filter((row) => requiredTags.every((tag) => row.tags.includes(tag)));
      return { exit: 0, output: JSON.stringify(rows) };
    }
    if (args.includes('restore')) {
      restores++;
      const target = args[args.indexOf('--target') + 1];
      mkdirSync(target, { mode: 0o700 });
      const folder = path.join(target, project.id);
      cpSync(saved, folder, { recursive: true });
    }
    return { exit: 0, output: 'fixture' };
  };
  const options = { root: projects, firstPort: 19080, id: project.id, archived: false, state, run };
  await assert.rejects(backupStaticProject({ ...options, approved: false }), /Explicit/);
  const receipt = await backupStaticProject({ ...options, approved: true });
  assert.equal(receipt.snapshot, snapshot);
  assert.equal(receipt.scope, 'full-project');
  assert.equal(existsSync(payload), false);
  assert.deepEqual(host.inspect(project.id), before);
  const manifest = JSON.parse(readFileSync(path.join(saved, 'manifest.json'), 'utf8'));
  assert.equal(manifest.projectId, project.id);
  assert.equal(manifest.releases.length, 2);
  assert.equal(existsSync(path.join(saved, 'project/activity.log')), false);
  const restore = await restoreProjectBackup({
    id: project.id,
    snapshot,
    state,
    approved: true,
    run,
  });
  assert.equal(restore.verified, true);
  assert.equal(
    readFileSync(path.join(source, 'releases', before.activeRelease, 'index.html'), 'utf8'),
    'new',
  );
  writeFileSync(
    path.join(
      restore.restoredTo,
      project.id,
      'project/releases',
      before.activeRelease,
      'index.html',
    ),
    'bad',
  );
  await assert.rejects(
    restoreProjectBackup({ id: project.id, snapshot, state, approved: true, run }),
    /manifest differs/,
  );
  assert.equal(restores, 1);
  assert.deepEqual(host.inspect(project.id), before);
});

test('Node backup accepts only the exact private restore receipt of a provisioned project', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'node-backup-restore-receipt-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const id = 'node-' + 'a'.repeat(32);
  const marker = path.join(root, '.pockethost-node-restore.json');
  const runtime = path.join(root, '.pockethost-node-runtime.json');
  const write = (value) => writeFileSync(marker, JSON.stringify(value) + '\n', { mode: 0o600 });
  const receipt = { restored: id, state: 'stopped', revision: 'b'.repeat(64) };
  mkdirSync(path.join(root, 'releases'), { mode: 0o700 });
  writeFileSync(path.join(root, '.pockethost-node.json'), '{}', { mode: 0o600 });
  writeFileSync(runtime, '{}', { mode: 0o600 });
  assert.equal(reviewNodeBackupEntries(root, id, true), null);
  write(receipt);
  assert.deepEqual(JSON.parse(reviewNodeBackupEntries(root, id, true)), receipt);

  write({ ...receipt, restored: 'node-' + 'c'.repeat(32) });
  assert.throws(
    () => reviewNodeBackupEntries(root, id, true),
    /Invalid Node archive restore receipt/,
  );
  write({ ...receipt, state: 'running' });
  assert.throws(
    () => reviewNodeBackupEntries(root, id, true),
    /Invalid Node archive restore receipt/,
  );
  write({ ...receipt, unexpected: true });
  assert.throws(
    () => reviewNodeBackupEntries(root, id, true),
    /Invalid Node archive restore receipt/,
  );
  write(receipt);
  const extra = path.join(root, 'unexpected.json');
  writeFileSync(extra, '{}', { mode: 0o600 });
  assert.throws(
    () => reviewNodeBackupEntries(root, id, true),
    /Unexpected Node backup project entries/,
  );
  rmSync(extra);
  rmSync(marker);
  symlinkSync(runtime, marker);
  assert.throws(() => reviewNodeBackupEntries(root, id, true), /Untrusted Node runtime file/);
  rmSync(marker);
  rmSync(runtime);
  write(receipt);
  assert.throws(
    () => reviewNodeBackupEntries(root, id, false),
    /Unexpected Node backup project entries/,
  );
});
