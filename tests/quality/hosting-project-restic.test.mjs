import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { ResticWorkspaceAdmin } from '../../src/modules/host/termux-restic-admin.ts';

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
