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
  readFileSync,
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
  let restores = 0;
  let failRestore = false;
  let failedStaging = null;
  let partialCapture = false;
  let ambiguousCapture = false;
  let zeroCapture = false;
  let unreadableInventory = false;
  let overviewPressure = false;
  let authorized = true;
  let enabled = true;
  const run = async (_binary, args, options) => {
    if (args.includes('init')) {
      mkdirSync(path.join(state, 'repo'), { mode: 0o700 });
      writeFileSync(path.join(state, 'repo/config'), '{}');
    }
    if (args.includes('backup')) {
      if (zeroCapture) return { exit: 0, output: 'fixture' };
      const projectId = args.at(-1);
      const source = path.join(options.cwd, projectId);
      const snapshot = String(snapshots.length + 1).repeat(64);
      cpSync(source, path.join(home, snapshot), { recursive: true });
      snapshots.push({
        id: snapshot,
        time: '2026-12-16T00:00:0' + snapshots.length + 'Z',
        paths: [source],
        tags: args.filter((arg, index) => args[index - 1] === '--tag'),
      });
      if (ambiguousCapture) snapshots.push({ ...snapshots.at(-1), id: 'f'.repeat(64) });
    }
    if (args.includes('backup') && partialCapture) {
      rmSync(path.join(home, snapshots.at(-1).id, 'project/source.txt'));
      return { exit: 3, output: 'fixture omitted local source' };
    }
    if (args.includes('snapshots')) {
      const tagIndex = args.indexOf('--tag');
      const requiredTags = tagIndex < 0 ? [] : args[tagIndex + 1].split(',');
      if (unreadableInventory && requiredTags.length > 1) return { exit: 0, output: 'invalid' };
      const rows = snapshots.filter((row) => requiredTags.every((tag) => row.tags.includes(tag)));
      if (args[args.indexOf('--group-by') + 1] === 'paths') {
        assert.equal(args[args.indexOf('--latest') + 1], '40');
        if (overviewPressure) return { exit: 0, output: '[]'.padEnd(170000, ' ') };
        const groups = new Map();
        for (const row of rows) {
          const key = row.paths.join(',');
          if (!groups.has(key)) groups.set(key, { group_key: { paths: row.paths }, snapshots: [] });
          groups.get(key).snapshots.push(row);
        }
        return { exit: 0, output: JSON.stringify([...groups.values()]) };
      }
      return { exit: 0, output: JSON.stringify(rows) };
    }
    if (args.includes('restore')) {
      restores++;
      const snapshot = args[args.indexOf('restore') + 1];
      const row = snapshots.find((item) => item.id === snapshot);
      const dest = args[args.indexOf('--target') + 1];
      const projectId = path.basename(row.paths[0]);
      const pending = JSON.parse(
        readFileSync(
          path.join(state, 'restore-receipts', projectId + '-' + snapshot + '.json'),
          'utf8',
        ),
      );
      assert.deepEqual(pending, {
        projectId,
        snapshot,
        state: 'unconfirmed',
        stagingId: path.basename(dest),
      });
      assert.equal(existsSync(dest), false);
      mkdirSync(dest, { mode: 0o700 });
      if (failRestore) {
        failedStaging = dest;
        writeFileSync(path.join(dest, 'partial'), 'synthetic partial restore', { mode: 0o600 });
        return { exit: 1, output: 'fixture restore failed' };
      }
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
  overviewPressure = true;
  assert.deepEqual(await request('/project-backups'), {
    status: 409,
    body: { error: 'project-backup-inventory-pressure' },
  });
  assert.deepEqual(await request(route), scoped);
  authorized = false;
  assert.equal((await request('/project-backups')).status, 403);
  authorized = true;
  overviewPressure = false;
  assert.deepEqual(await request('/project-backups'), all);
  const foreign = snapshots.find((row) => row.paths[0].endsWith(other)).id;
  assert.equal((await request(route + '/' + foreign + '/stage', { approved: true })).status, 400);
  const staged = await request(route + '/' + first + '/stage', { approved: true });
  assert.equal(staged.status, 200);
  assert.equal(staged.body.verified, true);
  assert.equal(staged.body.restoredLive, false);
  assert.match(staged.body.stagingId, /^restore-/);
  assert.equal(JSON.stringify(staged.body).includes(home), false);
  assert.deepEqual(await request(route + '/' + first + '/stage'), {
    status: 200,
    body: { state: 'verified', projectId: id, snapshot: first, stagingId: staged.body.stagingId },
  });
  assert.equal(restores, 1);
  const reopened = await request(route + '/' + first + '/stage', { approved: true });
  assert.deepEqual(reopened, staged);
  assert.equal(restores, 1);
  assert.equal(
    (await request('/' + other + '/project-backups/' + first + '/stage')).body.state,
    'none',
  );
  authorized = false;
  assert.equal((await request(route + '/' + first + '/stage')).status, 403);
  authorized = true;
  rmSync(path.join(state, 'restores', staged.body.stagingId), { recursive: true });
  assert.equal((await request(route + '/' + first + '/stage')).body.state, 'unconfirmed');
  assert.equal((await request(route + '/' + first + '/stage', { approved: true })).status, 409);
  assert.equal(restores, 1);
  assert.equal(existsSync(path.join(state, 'payloads', id)), false);
  const otherRoute = '/' + other + '/project-backups/' + foreign + '/stage';
  failRestore = true;
  assert.equal((await request(otherRoute, { approved: true })).status, 409);
  assert.deepEqual((await request(otherRoute)).body, {
    projectId: other,
    snapshot: foreign,
    state: 'unconfirmed',
  });
  assert(failedStaging);
  const failedReceipt = JSON.parse(
    readFileSync(path.join(state, 'restore-receipts', other + '-' + foreign + '.json'), 'utf8'),
  );
  assert.deepEqual(failedReceipt, {
    projectId: other,
    snapshot: foreign,
    state: 'unconfirmed',
    stagingId: path.basename(failedStaging),
  });
  assert.equal(
    readFileSync(path.join(failedStaging, 'partial'), 'utf8'),
    'synthetic partial restore',
  );
  failRestore = false;
  assert.equal((await request(otherRoute, { approved: true })).status, 409);
  assert.equal(restores, 2);
  partialCapture = true;
  const partial = await request(route, { approved: true, archived: false });
  assert.equal(partial.status, 409);
  assert.equal(partial.body.snapshot, undefined);
  const partialId = snapshots.at(-1).id;
  const partialList = await request(route);
  assert.equal(
    partialList.body.snapshots.find((row) => row.snapshot === partialId).quality,
    'incomplete',
  );
  assert.equal(partialList.body.snapshots.find((row) => row.snapshot === first).quality, undefined);
  assert.equal((await request(route + '/' + partialId + '/stage', { approved: true })).status, 409);
  assert.equal(restores, 2);
  partialCapture = false;
  ambiguousCapture = true;
  const ambiguous = await request(route, { approved: true, archived: false });
  assert.equal(ambiguous.status, 409);
  const two = snapshots.slice(-2);
  ambiguousCapture = false;
  unreadableInventory = true;
  const uncertain = await request(route, { approved: true, archived: false });
  assert.notEqual(uncertain.status, 201);
  const unknown = snapshots.at(-1);
  unreadableInventory = false;
  const later = await request(route);
  assert.equal(later.status, 200);
  for (const row of [...two, unknown]) {
    assert.equal(
      later.body.snapshots.find((item) => item.snapshot === row.id).quality,
      'incomplete',
    );
    assert.equal((await request(route + '/' + row.id + '/stage', { approved: true })).status, 409);
  }
  assert.equal(later.body.snapshots.find((item) => item.snapshot === first).quality, undefined);
  const beforeZero = snapshots.length;
  zeroCapture = true;
  assert.equal((await request(route, { approved: true, archived: false })).status, 409);
  zeroCapture = false;
  assert.equal(snapshots.length, beforeZero);

  const firstAttempt = snapshots
    .find((item) => item.id === first)
    .tags.find((tag) => tag.startsWith('pockethost-attempt-'))
    .slice('pockethost-attempt-'.length);
  writeFileSync(
    path.join(state, 'completed-attempts', id + '-' + firstAttempt + '-' + first),
    'corrupt',
    { mode: 0o600 },
  );
  const damaged = await request(route);
  assert.equal(damaged.status, 200);
  assert.equal(
    damaged.body.snapshots.find((item) => item.snapshot === first).quality,
    'incomplete',
  );
  assert.equal(restores, 2);
  assert.equal((await request(route + '?unexpected=true')).status, 404);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects' + route, 'POST'), 800000);
  assert.equal(upstreamTimeoutMs('/api/v1/python-projects/project-backups', 'GET'), 60000);
});
