import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { ResticWorkspaceAdmin } from '../../src/modules/host/termux-restic-admin.ts';
import {
  parseSnapshotRecords,
  ResticInventoryPressure,
} from '../../src/modules/host/restic-snapshot-inventory.ts';
import { executeFixed } from '../../src/modules/host/termux-admin.ts';

test('project Restic scopes exact staged payloads in one repository, never live files', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'project-restic-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'project-restic');
  const id = 'node-' + 'a'.repeat(32);
  const other = 'python-' + 'b'.repeat(32);
  const tag = 'pockethost-project-' + id;
  const source = path.join(state, 'payloads', id);
  const first = ResticWorkspaceAdmin.project(id, state);
  const second = ResticWorkspaceAdmin.project(other, state);
  const snapshot = 'a'.repeat(64);
  const foreign = 'b'.repeat(64);
  const time = '2026-12-16T00:00:00Z';
  const calls = [];
  const run = async (_binary, args, options) => {
    calls.push({ args, options });
    if (args.includes('init')) {
      mkdirSync(path.join(state, 'repo'), { mode: 0o700 });
      writeFileSync(path.join(state, 'repo/config'), '{}');
    }
    if (args.includes('snapshots'))
      return {
        exit: 0,
        output: JSON.stringify([
          { id: snapshot, time, paths: [source], tags: [tag] },
          { id: foreign, time, paths: [source], tags: ['pockethost-node'] },
          { id: foreign, time, paths: [source, root], tags: [tag] },
          { id: foreign, time, paths: [path.join(state, 'payloads', other)], tags: [tag] },
        ]),
      };
    if (args.includes('restore')) mkdirSync(args[args.indexOf('--target') + 1], { mode: 0o700 });
    return { exit: 0, output: 'fixture' };
  };
  assert.throws(() => ResticWorkspaceAdmin.project('../escape', state), /Invalid/);
  assert.equal(first.inspectConfiguration(), 'not-configured');
  await assert.rejects(first.backup(run));
  assert.equal(existsSync(state), false);
  mkdirSync(source, { recursive: true, mode: 0o700 });
  writeFileSync(path.join(source, 'manifest.json'), '{}', { mode: 0o600 });
  await first.backup(run);
  const backup = calls.find(({ args }) => args.includes('backup'));
  assert.deepEqual(backup.args.slice(2), ['backup', '--tag', tag, '--', id]);
  assert.equal(backup.options.cwd, path.dirname(source));
  rmSync(source, { recursive: true });
  assert.deepEqual(await first.snapshots(run), [{ id: snapshot, time, paths: [source] }]);
  assert.deepEqual(await second.snapshots(run), []);
  await assert.rejects(first.restoreToStaging(foreign, run), /Unknown/);
  const restored = await first.restoreToStaging(snapshot, run);
  assert.ok(restored.restoredTo.startsWith(path.join(state, 'restores')));
  assert.ok(calls.find(({ args }) => args.includes('restore')).args.includes('--verify'));
  assert.equal(existsSync(source), false);
  await assert.rejects(first.forget(snapshot, run), /not admitted/);
  await assert.rejects(first.backupScope('home', run), /system repository/);
});

test('scoped listing and exact historic snapshot are independent of large repository display inventory', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'project-restic-large-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'restic');
  const id = 'node-' + 'a'.repeat(32);
  const source = path.join(state, 'payloads', id);
  const tag = 'pockethost-project-' + id;
  mkdirSync(path.join(state, 'repo'), { recursive: true, mode: 0o700 });
  writeFileSync(path.join(state, 'repo/config'), '{}');
  writeFileSync(path.join(state, 'password'), 'f'.repeat(64), { mode: 0o600 });
  const snapshots = Array.from({ length: 2101 }, (_, index) => ({
    id: index.toString(16).padStart(64, '0'),
    time: new Date(1700000000000 + index * 1000).toISOString(),
    paths: [source],
    tags: [tag],
  }));
  const run = async (_bin, args) => {
    assert.ok(args.includes('snapshots'));
    if (args[args.indexOf('--group-by') + 1] === 'paths') {
      assert.equal(args[args.indexOf('--latest') + 1], '40');
      const groups = [{ group_key: { paths: [source] }, snapshots: snapshots.slice(-40) }];
      return { exit: 0, output: JSON.stringify(groups) };
    }
    const exact = args.find((arg) => /^[a-f0-9]{64}$/.test(arg));
    if (exact) assert.deepEqual(args.slice(2), ['snapshots', '--json', exact]);
    else {
      assert.equal(args[args.indexOf('--tag') + 1], tag);
      assert.equal(args[args.indexOf('--path') + 1], source);
    }
    if (exact)
      return { exit: 0, output: JSON.stringify(snapshots.filter((row) => row.id === exact)) };
    assert.equal(args[args.indexOf('--latest') + 1], '40');
    assert.equal(args[args.indexOf('--group-by') + 1], '');
    return { exit: 0, output: JSON.stringify(snapshots.slice(-40)) };
  };
  const host = ResticWorkspaceAdmin.project(id, state);
  assert.equal((await ResticWorkspaceAdmin.projectInventory('node', state, run, id)).length, 40);
  assert.equal((await ResticWorkspaceAdmin.projectInventory('node', state, run)).length, 40);
  assert.equal((await host.projectSnapshot(snapshots[0].id, run)).id, snapshots[0].id);
});

test('overview pressure is explicit and bounded while scoped and historical inventory remain available', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'project-restic-pressure-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'restic');
  const id = 'node-' + 'a'.repeat(32);
  const source = path.join(state, 'payloads', id);
  const tag = 'pockethost-project-' + id;
  const snapshot = '1'.repeat(64);
  const row = { id: snapshot, time: '2026-12-16T00:00:00Z', paths: [source], tags: [tag] };
  mkdirSync(path.join(state, 'repo'), { recursive: true, mode: 0o700 });
  writeFileSync(path.join(state, 'repo/config'), '{}');
  writeFileSync(path.join(state, 'password'), 'f'.repeat(64), { mode: 0o600 });
  const grouped = Array.from({ length: 1000 }, (_, i) => {
    const projectId = 'node-' + i.toString(16).padStart(32, '0');
    const paths = [path.join(state, 'payloads', projectId)];
    return {
      group_key: { paths },
      snapshots: [
        {
          ...row,
          id: i.toString(16).padStart(64, '0'),
          paths,
          tags: ['pockethost-project-' + projectId],
        },
      ],
    };
  });
  const encoded = JSON.stringify(grouped);
  assert.ok(encoded.length > 192000);
  let mode = 'truncated';
  const run = async (_bin, args, options) => {
    if (args[args.indexOf('--group-by') + 1] === 'paths') {
      if (mode === 'native-buffer')
        return executeFixed(
          process.execPath,
          ['-e', 'process.stdout.write("x".repeat(200000))'],
          options,
        );
      return { exit: 0, output: encoded.slice(-options.outputLimit) };
    }
    return { exit: 0, output: JSON.stringify([row]) };
  };
  const host = ResticWorkspaceAdmin.project(id, state);
  for (const pressureMode of ['truncated', 'native-buffer']) {
    mode = pressureMode;
    await assert.rejects(
      ResticWorkspaceAdmin.projectInventory('node', state, run),
      ResticInventoryPressure,
    );
    assert.equal(
      (await ResticWorkspaceAdmin.projectInventory('node', state, run, id))[0].snapshot,
      snapshot,
    );
    assert.equal((await host.projectSnapshot(snapshot, run)).id, snapshot);
  }
  const groups = Array.from({ length: 51 }, () => ({
    group_key: {},
    snapshots: Array(40).fill(null),
  }));
  assert.throws(
    () => parseSnapshotRecords(JSON.stringify(groups), state, source, tag, true, 'node'),
    ResticInventoryPressure,
  );
});
