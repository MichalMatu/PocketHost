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
  writeFileSync,
} from 'node:fs';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { backupStaticProject } from '../../src/modules/host/site-project-backup.ts';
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
  const tag = 'pockethost-project-' + project.id;
  const records = [];
  let corrupt = false;
  const run = async (_binary, args) => {
    if (args.includes('init')) {
      mkdirSync(path.join(state, 'repo'), { mode: 0o700 });
      writeFileSync(path.join(state, 'repo/config'), '{}');
    }
    if (args.includes('backup')) {
      cpSync(payload, saved, { recursive: true });
      records.push({ id: snapshot, time: '2026-12-16T00:00:00Z', paths: [payload], tags: [tag] });
    }
    if (args.includes('snapshots')) return { exit: 0, output: JSON.stringify(records) };
    if (args.includes('restore')) {
      const target = args[args.indexOf('--target') + 1];
      mkdirSync(target, { mode: 0o700 });
      const folder = path.join(target, project.id);
      cpSync(saved, folder, { recursive: true });
      if (corrupt)
        writeFileSync(
          path.join(folder, 'project/releases', before.activeRelease, 'index.html'),
          'bad',
        );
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
  corrupt = true;
  await assert.rejects(
    restoreProjectBackup({ id: project.id, snapshot, state, approved: true, run }),
    /manifest differs/,
  );
  assert.deepEqual(host.inspect(project.id), before);
});
