import assert from 'node:assert/strict';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  closeSync,
  openSync,
  constants,
  existsSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fixture, token, selection } from './python-project-http-fixture.mjs';

test('registered Python route preserves existing Node and Static registration', () => {
  const config = readFileSync('apps/admin/vite.config.ts', 'utf8');
  assert.match(
    config,
    /middlewares\.use\("\/api\/v1\/python-projects", createPythonProjectHttpApi\(\)\)/,
  );
  assert.match(config, /ownedSiteFleetApi\(\)/);
  assert.match(config, /nodeProjectApi\(\)/);
});

test('disabled and unauthorized requests cannot reach project effects', async (t) => {
  const disabled = await fixture(t, false);
  assert.equal((await disabled.call('/')).status, 404);
  const { call, projects, calls } = await fixture(t);
  assert.equal(
    (await call('/', { name: 'Python fixture' }, { origin: 'https://other.invalid' })).status,
    403,
  );
  assert.equal(
    (await call('/', { name: 'Python fixture' }, { 'x-pockethost-node-owner': 'wrong' })).status,
    403,
  );
  assert.equal(
    (await call('/github/preview', selection, { 'x-pockethost-intent': 'wrong' })).status,
    403,
  );
  assert.equal((await call('/github/preview', { ...selection, extra: true })).status, 400);
  assert.equal((await call('/node-' + 'a'.repeat(32))).status, 404);
  assert.deepEqual(projects.list(), []);
  assert.deepEqual(calls, []);
});

test('HTTP preview, pinned import and catalog expose only the owned project projection', async (t) => {
  const { call, calls } = await fixture(t);
  const create = await call('/', { name: 'Python fixture' });
  assert.equal(create.status, 201);
  const id = create.body.project.id;
  const recovery = '/' + id + '/recovery-settings';
  assert.equal((await call(recovery)).status, 403);
  const auth = { 'x-pockethost-node-owner': token };
  assert.deepEqual((await call(recovery, undefined, auth)).body, { recovery: null });
  assert.equal(
    (
      await call(recovery, {
        expectedRevision: 0,
        restoreOnBoot: true,
        restartOnCrash: true,
      })
    ).status,
    409,
  );
  assert.equal((await call('/github/preview', selection)).status, 200);
  const input = {
    ...selection,
    expectedCandidate: null,
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [] },
    frontend: null,
    environment: { APP_SETTING: 'fixture-private-value' },
  };
  const staged = await call('/' + id + '/stage', input);
  assert.equal(staged.status, 200);
  const release = staged.body.project.candidateRelease;
  const listing = await call('/');
  assert.equal(listing.body.projects[0].candidateRelease, release);
  assert.equal(listing.body.projects[0].state, 'not-provisioned');
  assert.equal(JSON.stringify(listing).includes('fixture-private-value'), false);
  const releases = await call('/' + id + '/releases');
  assert.equal(releases.status, 200);
  assert.deepEqual(releases.body.releases, [release]);
  const details = await call('/' + id + '/releases/' + release);
  assert.equal(details.status, 200);
  assert.equal(details.body.release.commit, selection.commit);
  assert.equal(details.body.release.preparation, 'not-prepared');
  assert.deepEqual(details.body.release.files, ['server.py']);
  assert.equal(JSON.stringify(details).includes('fixture-private-value'), false);
  assert.equal((await call('/' + id + '/releases/r-' + 'b'.repeat(32))).status, 409);
  assert.equal((await call('/' + id + '/stage', input)).status, 409);
  assert.equal(
    (await call('/' + id + '/start', { expectedRelease: release, approved: true })).status,
    409,
  );
  assert.equal((await call('/' + id + '/prepare', { release, approved: false })).status, 400);
  assert.deepEqual(calls, ['preview', 'read']);
  const archive = {
    expectedName: create.body.project.name,
    expectedCreatedAt: create.body.project.createdAt,
    expectedCandidate: release,
    approved: true,
  };
  assert.equal(
    (await call('/' + id + '/archive', { ...archive, expectedCandidate: null })).status,
    409,
  );
  assert.deepEqual(await call('/' + id + '/archive', archive), {
    status: 200,
    body: { archived: id },
  });
  assert.deepEqual((await call('/')).body.projects, []);
  assert.equal((await call('/archived')).status, 403);
  const archives = await call('/archived', undefined, auth);
  assert.equal(archives.body.archives[0].id, id);
  const archiveDetails = await call('/' + id + '/archive-revision', undefined, auth);
  assert.equal(archiveDetails.status, 200);
  assert.equal(
    (
      await call('/' + id + '/restore-archive', {
        approved: true,
        expectedRevision: archiveDetails.body.revision,
      })
    ).status,
    200,
  );
  assert.equal((await call('/')).body.projects[0].candidateRelease, release);
  assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
});

test('trusted LAN reuses existing host-selected access without a new token', async (t) => {
  const { call } = await fixture(t, true, 'trusted-lan');
  assert.equal(
    (await call('/', { name: 'Python fixture' }, { 'x-pockethost-node-owner': '' })).status,
    201,
  );
});

test('snapshot HTTP routes are owner-scoped, typed and staging-only', async (t) => {
  const { call, runtime } = await fixture(t);
  const created = await call('/', { name: 'Python backup' });
  const id = created.body.project.id;
  const route = '/' + id + '/snapshots';
  const sid = 'snapshot-' + 'a'.repeat(32);
  const release = 'r-' + 'b'.repeat(32);
  const effects = [];
  runtime.snapshotData = async (...args) => {
    effects.push(['capture', ...args]);
    return { snapshot: sid, integrity: 'byte-verified', databaseConsistency: 'not-checked' };
  };
  runtime.verifySnapshot = (...args) => {
    effects.push(['verify', ...args]);
    return { snapshot: sid, integrity: 'byte-verified' };
  };
  runtime.stageSnapshot = async (...args) => {
    effects.push(['stage', ...args]);
    return { snapshot: sid, restoredLive: false };
  };
  assert.equal((await call(route)).status, 403);
  const listing = await call(route, undefined, { 'x-pockethost-node-owner': token });
  assert.equal(listing.status, 200);
  assert.deepEqual(listing.body.snapshots, []);
  assert.equal((await call(route, { expectedRelease: release, approved: false })).status, 400);
  assert.equal((await call(route + '/' + sid + '/verify', { extra: true })).status, 400);
  assert.equal((await call(route + '/' + sid + '/stage', { approved: false })).status, 400);
  assert.equal((await call(route + '/' + sid + '/restore', { approved: true })).status, 404);
  assert.equal(
    (
      await call(
        route,
        { expectedRelease: release, approved: true },
        {
          'x-pockethost-node-owner': 'wrong',
        },
      )
    ).status,
    403,
  );
  assert.deepEqual(effects, []);
  const captured = await call(route, { expectedRelease: release, approved: true });
  assert.equal(captured.status, 201);
  assert.equal(captured.body.snapshot.databaseConsistency, 'not-checked');
  assert.equal((await call(route + '/' + sid + '/verify', {})).status, 200);
  const staged = await call(route + '/' + sid + '/stage', { approved: true });
  assert.equal(staged.body.snapshot.restoredLive, false);
  assert.deepEqual(effects, [
    ['capture', id, release, true],
    ['verify', id, sid],
    ['stage', id, sid, true],
  ]);
});

test('Python health is read-only and owner-scoped; stopped projects cannot advertise access', async (t) => {
  const { call, runtime } = await fixture(t);
  const created = await call('/', { name: 'Python health' });
  const id = created.body.project.id;
  const route = '/' + id + '/health';
  let probes = 0;
  runtime.applicationTarget = async () => {
    probes++;
    return null;
  };
  assert.equal((await call(route)).status, 403);
  const result = await call(route, undefined, { 'x-pockethost-node-owner': token });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.health, {
    projectId: id,
    release: null,
    port: null,
    ready: false,
    lanPort: null,
  });
  assert.equal((await call(route, {})).status, 404);
  assert.equal(probes, 0);
});

test('Python unit log reads are owner-scoped and do not accept write requests', async (t) => {
  const { call, runtime } = await fixture(t);
  const created = await call('/', { name: 'Python logs' });
  const id = created.body.project.id;
  const route = '/' + id + '/logs';
  const access = { 'x-pockethost-node-owner': token };
  assert.equal((await call(route, undefined, access)).status, 409);
  let reads = 0;
  runtime.logs = (projectId) => {
    assert.equal(projectId, id);
    reads++;
    return { projectId: id, activeRelease: 'r-' + 'b'.repeat(32), lines: ['fixture'] };
  };
  assert.equal((await call(route)).status, 403);
  assert.equal((await call(route, {}, access)).status, 404);
  assert.equal(reads, 0);
  assert.deepEqual((await call(route, undefined, access)).body.logs.lines, ['fixture']);
  assert.equal(reads, 1);
});

test('archive removes only the exact empty project from the active catalog', async (t) => {
  const { call, projects } = await fixture(t);
  const a = (await call('/', { name: 'Archive fixture' })).body.project;
  const b = (await call('/', { name: 'Keep fixture' })).body.project;
  const route = '/' + a.id + '/archive';
  const body = {
    expectedName: a.name,
    expectedCreatedAt: a.createdAt,
    expectedCandidate: null,
    approved: true,
  };
  assert.equal((await call(route, { ...body, expectedName: b.name })).status, 409);
  assert.equal((await call(route, { ...body, approved: false })).status, 400);
  assert.equal((await call(route, { ...body, expectedActiveRelease: null })).status, 400);
  assert.equal(
    (await call(route, { ...body, expectedActiveRelease: 'r-' + 'a'.repeat(32) })).status,
    409,
  );
  const denied = await call(route, body, { 'x-pockethost-node-owner': 'wrong' });
  assert.equal(denied.status, 403);
  assert.equal(projects.list().length, 2);
  assert.deepEqual(await call(route, body), { status: 200, body: { archived: a.id } });
  const remaining = projects.list().map((row) => row.id);
  assert.deepEqual(remaining, [b.id]);
  assert.equal((await call(route, body)).status, 409);
});

test('Python traffic exposes owned project aggregates and validates ranges without mutations', async (t) => {
  const { call } = await fixture(t);
  const id = (await call('/', { name: 'Python traffic' })).body.project.id;
  const route = '/' + id + '/traffic';
  assert.deepEqual(await call(route + '?range=7d'), {
    status: 200,
    body: { projectId: id, state: 'missing' },
  });
  assert.equal((await call(route + '?range=invalid')).status, 400);
  assert.equal((await call(route + '?range=24h&range=7d')).status, 400);
  assert.equal((await call(route, {})).status, 404);
  assert.equal((await call('/python-' + 'f'.repeat(32) + '/traffic')).status, 409);
});

test('Python publication requires owned access, approval and ready target, with isolated lifecycle', async (t) => {
  const state = new Map();
  const stopped = (siteId) => ({ siteId, state: 'stopped', url: null, reason: null });
  const publications = {
    status: (id) => state.get(id) ?? stopped(id),
    statuses: () => [...state.values()],
    async start(id) {
      const item = {
        siteId: id,
        state: 'url-assigned',
        url: 'https://python-http.trycloudflare.com',
        reason: null,
      };
      state.set(id, item);
      return item;
    },
    async stop(id) {
      state.delete(id);
      return stopped(id);
    },
  };
  const { call, runtime } = await fixture(t, true, 'protected', publications);
  const id = (await call('/', { name: 'Public fixture' })).body.project.id;
  const route = '/' + id;
  assert.equal((await call(route + '/publication')).status, 403);
  const access = { 'x-pockethost-node-owner': token };
  assert.deepEqual((await call(route + '/publication', undefined, access)).body, {
    publication: stopped(id),
    enabled: true,
    named: { publications: [], enabled: true, tunnel: null },
  });
  assert.equal((await call(route + '/publish-public', { approved: false })).status, 400);
  assert.equal((await call(route + '/publish-public', { approved: true })).status, 409);
  runtime.applicationTarget = async (projectId) => ({ projectId, port: 19400 });
  assert.equal((await call(route + '/publish-public', { approved: true })).status, 200);
  assert.equal((await call('/publication', undefined, access)).body.publications.length, 1);
  assert.equal(
    (await call(route + '/unpublish-public', { approved: true })).body.publication.state,
    'stopped',
  );
  assert.equal((await call('/publication', undefined, access)).body.publications.length, 0);
});

for (const directDelete of [false, true])
  test(
    directDelete
      ? 'provisioned Python direct deletion API preserves snapshot and rejects stale or published project'
      : 'provisioned Python archive HTTP restores stopped, rejects stale or published archive',
    async (t) => {
      const fds = [];
      t.after(() => {
        for (const fd of fds.splice(0)) closeSync(fd);
      });
      let published = false;
      const publications = {
        status: (siteId) => ({
          siteId,
          state: published ? 'url-assigned' : 'stopped',
          url: published ? 'https://fixture.trycloudflare.com' : null,
          reason: null,
        }),
        statuses: () => [],
      };
      const { call, root, projectRoot, projects, runtime } = await fixture(
        t,
        true,
        'protected',
        publications,
        {
          free: async () => true,
          lifecycleEffects: { status: async () => 'down: fixture', portFree: async () => true },
          retirementRun: async () => {
            for (const fd of fds.splice(0)) closeSync(fd);
            return { exit: 0, output: '' };
          },
        },
      );
      const a = projects.create('Provisioned restore fixture');
      const staged = projects.stage(a.id, null, {
        ...selection,
        files: { 'server.py': Buffer.from('print(1)') },
        runtime: {
          source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
          profile: 'debian12-arm64',
          guestPackages: [],
          entrypointArgs: [],
          initializationArgs: null,
        },
        http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
        data: {
          layout: 'environment',
          bindings: [{ environment: 'DB_URL', path: 'db/app.db', format: 'sqlite-url' }],
        },
        frontend: null,
        environment: {},
      });
      const release = staged.candidateRelease;
      const folder = path.join(projectRoot, a.id, 'releases', release);
      mkdirSync(path.join(folder, 'venv'), { mode: 0o700 });
      mkdirSync(path.join(folder, 'venv/bin'), { mode: 0o700 });
      writeFileSync(path.join(folder, 'venv/bin/python'), '', { mode: 0o700 });
      writeFileSync(
        path.join(folder, '.python-venv-prepared.json'),
        JSON.stringify({
          profile: 'debian12-arm64',
          requirementsSha256: null,
        }),
        { mode: 0o600 },
      );
      const provisioned = await runtime.provision(a.id, release, [], true);
      const data = path.join(projectRoot, a.id, 'data/db/app.db');
      writeFileSync(data, 'fixture data', { mode: 0o600 });
      for (const relative of ['supervise', 'log/supervise']) {
        const dir = path.join(root, 'services', a.id, relative);
        mkdirSync(dir, { mode: 0o700 });
        const fifo = path.join(dir, 'ok');
        assert.equal(spawnSync('mkfifo', [fifo]).status, 0);
        fds.push(openSync(fifo, constants.O_RDWR | constants.O_NONBLOCK));
      }
      const route = '/' + a.id;
      if (directDelete) {
        const auth = { 'x-pockethost-node-owner': token };
        const backup = path.join(root, 'independent.snapshot');
        writeFileSync(backup, 'fixture backup', { mode: 0o600 });
        assert.equal((await call(route + '/project-deletion-review')).status, 403);
        const review = await call(route + '/project-deletion-review', undefined, auth);
        assert.equal(review.status, 200, JSON.stringify(review.body));
        assert.equal(review.body.state, 'reviewed-stopped');
        const approval = { approved: true, name: a.name, expectedRevision: review.body.revision };
        assert.equal(
          (
            await call(
              route + '/delete-project',
              approval,
              { 'x-pockethost-node-owner': '' },
              'DELETE',
            )
          ).status,
          403,
        );
        assert.equal(
          (
            await call(
              route + '/delete-project',
              { ...approval, expectedRevision: 'stale' },
              {},
              'DELETE',
            )
          ).status,
          409,
        );
        published = true;
        assert.equal((await call(route + '/delete-project', approval, {}, 'DELETE')).status, 409);
        published = false;
        assert.equal(readFileSync(data, 'utf8'), 'fixture data');
        assert.deepEqual(await call(route + '/delete-project', approval, {}, 'DELETE'), {
          status: 200,
          body: { deleted: a.id, revision: review.body.revision },
        });
        assert.equal(existsSync(path.join(projectRoot, a.id)), false);
        assert.equal(existsSync(path.join(root, 'services', a.id)), false);
        assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
        assert.equal(readFileSync(backup, 'utf8'), 'fixture backup');
        return;
      }
      assert.equal(
        (
          await call(route + '/archive', {
            expectedName: a.name,
            expectedCreatedAt: a.createdAt,
            expectedCandidate: release,
            expectedActiveRelease: release,
            approved: true,
          })
        ).status,
        200,
      );
      const auth = { 'x-pockethost-node-owner': token };
      const inventory = await call('/archived', undefined, auth);
      assert.equal(inventory.body.archives[0].layout, 'provisioned');
      assert.equal((await call(route + '/archive-revision')).status, 403);
      const detail = await call(route + '/archive-revision', undefined, auth);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.state, 'attested-retained');
      const approval = { approved: true, expectedRevision: detail.body.revision };
      assert.equal(
        (await call(route + '/restore-archive', approval, { 'x-pockethost-node-owner': 'wrong' }))
          .status,
        403,
      );
      assert.equal(
        (await call(route + '/restore-archive', { ...approval, expectedRevision: 'stale' })).status,
        409,
      );
      published = true;
      assert.equal((await call(route + '/restore-archive', approval)).status, 409);
      assert.equal(existsSync(data), false);
      published = false;
      const restored = await call(route + '/restore-archive', approval);
      assert.equal(restored.status, 200);
      assert.equal(restored.body.state, 'stopped');
      const current = (await call(route)).body.project;
      assert.equal(current.port, provisioned.port);
      assert.equal(current.state, 'stopped');
      assert.equal(current.activeRelease, release);
      assert.equal(readFileSync(data, 'utf8'), 'fixture data');
      assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
      // Recreate only this isolated fixture's stopped supervisor witnesses.
      for (const relative of ['supervise', 'log/supervise']) {
        const dir = path.join(root, 'services', a.id, relative);
        mkdirSync(dir, { mode: 0o700, recursive: true });
        const fifo = path.join(dir, 'ok');
        assert.equal(spawnSync('mkfifo', [fifo]).status, 0);
        fds.push(openSync(fifo, constants.O_RDWR | constants.O_NONBLOCK));
      }
      const backup = path.join(root, 'independent.snapshot');
      writeFileSync(backup, 'fixture backup', { mode: 0o600 });
      const archivedAgain = await call(route + '/archive', {
        expectedName: a.name,
        expectedCreatedAt: a.createdAt,
        expectedCandidate: release,
        expectedActiveRelease: release,
        approved: true,
      });
      assert.equal(archivedAgain.status, 200, JSON.stringify(archivedAgain.body));
      assert.equal(existsSync(data), false);
      assert.equal((await call('/archived', undefined, auth)).body.archives[0].id, a.id);
      const review = await call(route + '/deletion-review', undefined, auth);
      assert.equal(review.status, 200, JSON.stringify(review.body));
      assert.equal(review.body.state, 'reviewed-retained');
      const deletion = { approved: true, name: a.name, expectedRevision: review.body.revision };
      assert.equal(
        (await call(route + '/delete-archive', { ...deletion, name: 'wrong' }, {}, 'DELETE'))
          .status,
        409,
      );
      assert.deepEqual(await call(route + '/delete-archive', deletion, {}, 'DELETE'), {
        status: 200,
        body: { deleted: a.id, revision: review.body.revision },
      });
      assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
      assert.equal(existsSync(path.join(projectRoot, '.retired', a.id)), false);
      assert.equal(readFileSync(backup, 'utf8'), 'fixture backup');
    },
  );

test('Python archived draft deletion HTTP protects owner confirmation and independent snapshots', async (t) => {
  const { call, root, projects } = await fixture(t);
  const a = projects.create('Delete fixture');
  const route = '/' + a.id;
  const auth = { 'x-pockethost-node-owner': token };
  const backup = path.join(root, 'independent.snapshot');
  writeFileSync(backup, 'fixture backup', { mode: 0o600 });
  const archived = await call(route + '/archive', {
    expectedName: a.name,
    expectedCreatedAt: a.createdAt,
    expectedCandidate: null,
    approved: true,
  });
  assert.equal(archived.status, 200);
  assert.equal((await call(route + '/deletion-review')).status, 403);
  const review = await call(route + '/deletion-review', undefined, auth);
  assert.equal(review.status, 200);
  assert.equal(review.body.name, a.name);
  const approval = { approved: true, name: a.name, expectedRevision: review.body.revision };
  assert.equal(
    (await call(route + '/delete-archive', approval, { 'x-pockethost-node-owner': '' }, 'DELETE'))
      .status,
    403,
  );
  assert.equal(
    (await call(route + '/delete-archive', approval, { 'x-pockethost-intent': '' }, 'DELETE'))
      .status,
    403,
  );
  assert.equal(
    (
      await call(
        route + '/delete-archive',
        { ...approval, expectedRevision: 'stale' },
        {},
        'DELETE',
      )
    ).status,
    409,
  );
  assert.equal(
    (await call(route + '/delete-archive', { ...approval, name: 'wrong' }, {}, 'DELETE')).status,
    409,
  );
  assert.deepEqual(await call(route + '/delete-archive', approval, {}, 'DELETE'), {
    status: 200,
    body: { deleted: a.id, revision: review.body.revision },
  });
  assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
  assert.equal(readFileSync(backup, 'utf8'), 'fixture backup');
});

test('Python direct draft deletion API requires owner and exact confirmation', async (t) => {
  const { call, root, projects } = await fixture(t);
  const a = projects.create('Direct deletion fixture');
  const route = '/' + a.id;
  const auth = { 'x-pockethost-node-owner': token };
  const backup = path.join(root, 'independent.snapshot');
  writeFileSync(backup, 'fixture backup', { mode: 0o600 });
  assert.equal((await call(route + '/project-deletion-review')).status, 403);
  const review = await call(route + '/project-deletion-review', undefined, auth);
  assert.equal(review.status, 200);
  const approval = { approved: true, name: a.name, expectedRevision: review.body.revision };
  assert.equal(
    (await call(route + '/delete-project', approval, { 'x-pockethost-node-owner': '' }, 'DELETE'))
      .status,
    403,
  );
  assert.equal(
    (await call(route + '/delete-project', approval, { 'x-pockethost-intent': '' }, 'DELETE'))
      .status,
    403,
  );
  assert.equal(
    (await call(route + '/delete-project', { ...approval, name: 'wrong' }, {}, 'DELETE')).status,
    409,
  );
  assert.deepEqual(await call(route + '/delete-project', approval, {}, 'DELETE'), {
    status: 200,
    body: { deleted: a.id, revision: review.body.revision },
  });
  assert.deepEqual(projects.list(), []);
  assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
  assert.equal(readFileSync(backup, 'utf8'), 'fixture backup');
});

test('Python Stop distinguishes publication refusal from an unknown stop outcome', async (t) => {
  let publication = 'url-assigned';
  const publications = {
    async status(id) {
      return { siteId: id, state: publication };
    },
  };
  const { call, runtime } = await fixture(t, true, 'protected', publications);
  const created = (await call('/', { name: 'Synthetic stop' })).body.project;
  const activeRelease = 'r-' + 'e'.repeat(32);
  const project = { ...created, activeRelease, state: 'running' };
  let stops = 0;
  runtime.status = async () => project;
  runtime.stop = async (id, approval) => {
    assert.equal(id, project.id);
    assert.equal(approval, true);
    stops++;
    return { ...project, state: 'stopped' };
  };
  const endpoint = '/' + project.id + '/stop';
  const request = { expectedRelease: activeRelease, approved: true };
  for (const phase of ['url-assigned', 'unknown']) {
    publication = phase;
    assert.deepEqual(await call(endpoint, request), {
      status: 409,
      body: { error: 'python-publication-blocks-runtime' },
    });
  }
  assert.equal(stops, 0);
  publication = 'stopped';
  assert.equal((await call(endpoint, request)).body.project.state, 'stopped');
  assert.equal(stops, 1);
});

test('a corrupt catalog has an explicit owner-only diagnostic and is never a successful partial read', async (t) => {
  const { call, projects } = await fixture(t);
  const bad = await call('/', { name: 'Corrupt fixture' });
  const good = await call('/', { name: 'Verified fixture' });
  assert.equal(bad.status, 201);
  assert.equal(good.status, 201);
  const id = bad.body.project.id;
  writeFileSync(path.join(projects.root, id, '.pockethost-python.json'), '{invalid');
  const response = await call('/', undefined, { 'x-pockethost-node-owner': token });
  assert.equal(response.status, 409);
  assert.deepEqual(response.body, {
    error: 'hosting-catalog-incomplete',
    inventory: {
      installedCount: 2,
      metadataVerifiedCount: 1,
      unavailable: [{ id, reason: 'metadata-unverified' }],
    },
  });
  const anonymous = await call('/', undefined, { 'x-pockethost-node-owner': 'wrong' });
  assert.notEqual(anonymous.status, 200);
  assert.notEqual(anonymous.body.error, 'hosting-catalog-incomplete');
  assert.equal(JSON.stringify(anonymous.body).includes(id), false);
  assert.equal((await call('/' + good.body.project.id)).status, 200);
});
