import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { serveProjectBackups } from '../../src/modules/host/hosting-project-backup-http.ts';
import { createProjectBackup } from '../../src/modules/host/hosting-project-backup.ts';
import { upstreamTimeoutMs } from '../../src/modules/host/lan-gateway.mjs';
import { createMutationQueue } from '../../src/modules/host/mutation-queue.ts';

test('common project backup HTTP scopes independent snapshots and never restores live', async (t) => {
  const home = mkdtempSync(path.join(realpathSync(os.tmpdir()), 'project-backup-http-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const state = path.join(home, 'restic');
  const id = 'node-' + 'a'.repeat(32);
  const other = 'node-' + 'b'.repeat(32);
  const site = 'site-' + 'c'.repeat(32);
  const snapshots = [];
  let captures = 0;
  let authorized = true;
  let enabled = true;
  const run = async (_binary, args, options) => {
    if (args.includes('init')) {
      mkdirSync(path.join(state, 'repo'), { mode: 0o700 });
      writeFileSync(path.join(state, 'repo/config'), '{}');
    }
    if (args.includes('backup')) {
      const projectId = args.at(-1);
      const source = path.join(options.cwd, projectId);
      const snapshot = String(snapshots.length + 1).repeat(64);
      cpSync(source, path.join(home, snapshot), { recursive: true });
      snapshots.push({
        id: snapshot,
        time: '2026-12-16T00:00:0' + snapshots.length + 'Z',
        paths: [source],
        tags: ['pockethost-project-' + projectId],
      });
    }
    if (args.includes('snapshots')) return { exit: 0, output: JSON.stringify(snapshots) };
    if (args.includes('restore')) {
      const snapshot = args[args.indexOf('restore') + 1];
      const row = snapshots.find((item) => item.id === snapshot);
      const dest = args[args.indexOf('--target') + 1];
      mkdirSync(dest, { mode: 0o700 });
      cpSync(path.join(home, snapshot), path.join(dest, path.basename(row.paths[0])), {
        recursive: true,
      });
    }
    return { exit: 0, output: 'fixture' };
  };
  const capture = (projectId, archived) => {
    captures++;
    return createProjectBackup({
      id: projectId,
      state,
      approved: true,
      run,
      capture(payload) {
        mkdirSync(path.join(payload, 'project'), { mode: 0o700 });
        writeFileSync(path.join(payload, 'project/source.txt'), projectId, { mode: 0o600 });
        return {
          name: 'Backup fixture',
          layout: archived ? 'archived' : 'active',
          releases: [],
          databaseConsistency: 'not-applicable',
        };
      },
    });
  };
  const serialize = createMutationQueue();
  const server = createServer(async (req, res) => {
    if (
      !(await serveProjectBackups(req, res, {
        kind: 'node',
        authorized,
        enabled,
        intent: 'owned-node-project',
        serialize,
        capture,
        state,
        run,
      }))
    ) {
      res.statusCode = 404;
      res.end('{}');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = async (route, body, intent = true) => {
    const response = await fetch(
      base + route,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(intent ? { origin: base, 'x-pockethost-intent': 'owned-node-project' } : {}),
            },
            body: JSON.stringify(body),
          },
    );
    return { status: response.status, body: await response.json() };
  };
  const route = '/' + id + '/project-backups';
  assert.deepEqual(await request(route), { status: 200, body: { snapshots: [], enabled: true } });
  assert.equal(existsSync(state), false);
  authorized = false;
  assert.equal((await request(route)).status, 403);
  authorized = true;
  assert.equal((await request(route, { approved: true, archived: false }, false)).status, 403);
  enabled = false;
  assert.equal((await request(route, { approved: true, archived: false })).status, 403);
  enabled = true;
  assert.equal(
    (await request(route, { approved: true, archived: false, path: '/foreign' })).status,
    400,
  );
  assert.equal(captures, 0);
  const created = await request(route, { approved: true, archived: false });
  assert.equal(created.status, 201);
  const first = created.body.snapshot;
  await capture(other, true);
  await capture(site, false);
  const scoped = await request(route);
  assert.equal(scoped.status, 200);
  assert.deepEqual(
    scoped.body.snapshots.map((row) => row.projectId),
    [id],
  );
  const all = await request('/project-backups');
  assert.deepEqual(all.body.snapshots.map((row) => row.projectId).sort(), [id, other].sort());
  assert.equal(JSON.stringify(all.body).includes(home), false);
  const foreign = snapshots.find((row) => row.paths[0].endsWith(other)).id;
  assert.equal((await request(route + '/' + foreign + '/stage', { approved: true })).status, 400);
  const staged = await request(route + '/' + first + '/stage', { approved: true });
  assert.equal(staged.status, 200);
  assert.equal(staged.body.verified, true);
  assert.equal(staged.body.restoredLive, false);
  assert.match(staged.body.stagingId, /^restore-/);
  assert.equal(JSON.stringify(staged.body).includes(home), false);
  assert.equal(existsSync(path.join(state, 'payloads', id)), false);
  assert.equal((await request(route + '?unexpected=true')).status, 404);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects' + route, 'POST'), 800000);
  assert.equal(upstreamTimeoutMs('/api/v1/python-projects/project-backups', 'GET'), 60000);
});
