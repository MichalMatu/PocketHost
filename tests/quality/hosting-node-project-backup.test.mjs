import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeProjectDataScope } from '../../src/modules/host/node-project-data-scope.ts';
import { backupNodeProject } from '../../src/modules/host/node-project-backup.ts';
import { restoreProjectBackup } from '../../src/modules/host/hosting-project-backup.ts';

test('Node project backup captures verified releases and detached data, never another project', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'node-project-backup-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'projects');
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  const nodeDataRoot = path.join(home, 'data');
  for (const dir of [serviceRoot, logRoot, nodeDataRoot]) mkdirSync(dir, { mode: 0o700 });
  const registerFile = path.join(home, 'registry.json');
  const state = path.join(home, 'project-restic');
  const host = new NodeProjectHost(root);
  const { id } = host.create('Node backup fixture');
  const other = host.create('Other fixture').id;
  const input = {
    packageJson: { name: 'fixture', version: '1.0.0', scripts: { start: 'node server.mjs' } },
    packageLock: {
      name: 'fixture',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: { '': { name: 'fixture', version: '1.0.0' } },
    },
    serverSource: 'console.log("old")',
  };
  host.stage(id, input);
  const current = host.stage(id, { ...input, serverSource: 'console.log("new")' }).project;
  const scope = new NodeProjectDataScope(root, nodeDataRoot);
  for (const projectId of [id, other]) {
    scope.provision(projectId, true);
    writeFileSync(path.join(nodeDataRoot, projectId, 'state/value.txt'), projectId, {
      mode: 0o600,
    });
  }
  const database = path.join(nodeDataRoot, id, 'db/app.sqlite');
  const db = new DatabaseSync(database);
  db.exec("CREATE TABLE fixture (value TEXT); INSERT INTO fixture VALUES ('saved')");
  db.close();
  chmodSync(database, 0o600);
  const payload = path.join(state, 'payloads', id);
  const saved = path.join(home, 'saved');
  const snapshot = 'a'.repeat(64);
  const records = [];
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
      const dest = args[args.indexOf('--target') + 1];
      mkdirSync(dest, { mode: 0o700 });
      cpSync(saved, path.join(dest, id), { recursive: true });
    }
    return { exit: 0, output: 'fixture' };
  };
  const context = {
    root,
    serviceRoot,
    logRoot,
    registerFile,
    nodeDataRoot,
    free: async () => true,
    status: async () => 'down: fixture',
  };
  const options = { context, id, archived: false, state, approved: true, run };
  const lock = path.join(root, '.node-ports.lock');
  writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
  await assert.rejects(backupNodeProject(options));
  rmSync(lock);
  const sidecar = database + '-wal';
  writeFileSync(sidecar, 'unverified', { mode: 0o600 });
  await assert.rejects(backupNodeProject(options), /standalone database files/);
  rmSync(sidecar);
  const receipt = await backupNodeProject(options);
  assert.equal(receipt.snapshot, snapshot);
  assert.equal(existsSync(payload), false);
  assert.equal(existsSync(path.join(saved, 'data', other)), false);
  const manifest = JSON.parse(readFileSync(path.join(saved, 'manifest.json'), 'utf8'));
  assert.equal(manifest.releases.length, 2);
  assert.equal(manifest.databaseConsistency, 'standalone-images-checked');
  assert.equal(readFileSync(path.join(saved, 'data', id, 'state/value.txt'), 'utf8'), id);
  assert.deepEqual(
    readFileSync(path.join(saved, 'data', id, 'db/app.sqlite')),
    readFileSync(database),
  );
  assert.equal(
    (await restoreProjectBackup({ id, state, snapshot, approved: true, run })).verified,
    true,
  );
  assert.equal(host.inspect(id).candidateRelease, current.candidateRelease);
  assert.equal(readFileSync(path.join(nodeDataRoot, other, 'state/value.txt'), 'utf8'), other);
});
