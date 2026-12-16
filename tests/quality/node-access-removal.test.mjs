import assert from 'node:assert/strict';
import test, { after, mock } from 'node:test';
import { createServer, request } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  renameSync,
  readdirSync,
  lstatSync,
} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { nodeProjectApi } from '../../apps/admin/plugins/node-project-api.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { inspectArchiveDeletion } from '../../src/modules/host/hosting-archive-deletion.ts';
import { nodeArchiveContext } from '../../src/modules/host/hosting-retained-archive-http.ts';
import { NamedPublicationStore } from '../../src/modules/host/named-publication-store.ts';
import {
  QuickTunnelRegistry,
  QuickTunnelSession,
} from '../../src/modules/host/quick-tunnel-session.mjs';
import {
  digest,
  runScript,
  nodeLogRun,
  portFree,
} from '../../src/modules/host/node-runit-probes.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';

// Named publication runtime captures its private directory at module import.
// Keep these isolated Node HTTP fixtures independent of the actual A8 registry.
const namedStore = mock.method(NamedPublicationStore.prototype, 'read', () => null);
after(() => namedStore.mock.restore());

const TOKEN = 'A'.repeat(40);
const PREFIX = '/data/data/com.termux/files/usr';
const envKeys = [
  'HOME',
  'POCKETHOST_ENABLE_OWNED_SITE_DEV',
  'POCKETHOST_ENABLE_NODE_HOSTING_DEV',
  'POCKETHOST_ENABLE_NODE_RUNTIME_DEV',
  'POCKETHOST_ENABLE_NODE_PUBLIC_DEV',
  'POCKETHOST_NODE_ACCESS_MODE',
  'POCKETHOST_NODE_OWNER_TOKEN',
];
const source = {
  packageJson: { name: 'node-e2e', version: '1.0.0', scripts: { start: 'node server.mjs' } },
  packageLock: {
    name: 'node-e2e',
    version: '1.0.0',
    lockfileVersion: 3,
    packages: { '': { name: 'node-e2e', version: '1.0.0' } },
  },
  serverSource:
    "import http from 'node:http'; http.createServer((q,r)=>{if(q.url==='/__pockethost/ready')r.setHeader('X-PocketHost-Ready',process.env.POCKETHOST_READINESS_NONCE);r.end('fixture');}).listen(Number(process.env.PORT),'127.0.0.1');",
};
function approval(project, active = null) {
  return {
    approved: true,
    expectedRevision: project.deploymentCount,
    expectedCandidate: project.candidateRelease,
    expectedActiveRelease: active,
  };
}
async function stopFixtureSupervisor(supervisor) {
  if (supervisor?.pid) {
    const exited =
      supervisor.exitCode === null && supervisor.signalCode === null
        ? once(supervisor, 'exit')
        : null;
    try {
      process.kill(-supervisor.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    if (exited) await exited;
  }
}

async function fixture(mode, secret, fn, publications, publicEnabled = false) {
  const previous = envKeys.map((key) => process.env[key]);
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-remove-'));
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  const root = path.join(home, 'PocketHost-NodeProjects');
  mkdirSync(serviceRoot, { mode: 0o700 });
  mkdirSync(logRoot, { mode: 0o700 });
  process.env.HOME = home;
  process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV = '1';
  process.env.POCKETHOST_ENABLE_NODE_HOSTING_DEV = '1';
  process.env.POCKETHOST_ENABLE_NODE_RUNTIME_DEV = '1';
  if (publicEnabled) process.env.POCKETHOST_ENABLE_NODE_PUBLIC_DEV = '1';
  else delete process.env.POCKETHOST_ENABLE_NODE_PUBLIC_DEV;
  process.env.POCKETHOST_NODE_ACCESS_MODE = mode;
  process.env.POCKETHOST_NODE_OWNER_TOKEN = secret;
  let handler;
  nodeProjectApi({ serviceRoot, logRoot, publications }).configureServer({
    middlewares: {
      use(_route, callback) {
        handler = callback;
      },
    },
  });
  const server = createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      res.statusCode = 500;
      res.end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const call = (route, body, headers = {}, method = body === undefined ? 'GET' : 'POST') =>
    new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const req = request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          path: route,
          method,
          headers: {
            host: '127.0.0.1:8787',
            connection: 'close',
            ...(payload === undefined
              ? {}
              : {
                  origin: 'http://127.0.0.1:8787',
                  'x-pockethost-intent': 'owned-node-project',
                  'content-type': 'application/json',
                  'content-length': Buffer.byteLength(payload),
                }),
            ...headers,
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            try {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString()),
              });
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      req.on('error', reject);
      req.setTimeout(90000, () => req.destroy(new Error('Fixture HTTP timeout')));
      req.end(payload);
    });
  let supervisor;
  let testFailure;
  let cleanupFailure;
  let failed = false;
  let cleanupFailed = false;
  try {
    await fn({
      call,
      handler,
      home,
      root,
      serviceRoot,
      logRoot,
      startSupervisor() {
        assert.equal(process.env.HOME, home);
        supervisor = spawn(PREFIX + '/bin/runsvdir', [serviceRoot], {
          detached: true,
          stdio: 'ignore',
          cwd: home,
        });
        return once(supervisor, 'spawn');
      },
    });
  } catch (error) {
    failed = true;
    testFailure = error;
  } finally {
    try {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await stopFixtureSupervisor(supervisor);
      if (publicEnabled && publications) {
        await Promise.allSettled(
          publications
            .statuses()
            .filter((s) => !['stopped', 'failed'].includes(s.state))
            .map((s) => publications.stop(s.siteId)),
        );
      }
      // Only the private mkdtemp fixture. runsv descendants may finish writing
      // their final status after runsvdir exits; use bounded filesystem retries.
      rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch (cleanupError) {
      cleanupFailed = true;
      cleanupFailure = cleanupError;
    } finally {
      envKeys.forEach((key, i) => {
        if (previous[i] === undefined) delete process.env[key];
        else process.env[key] = previous[i];
      });
    }
  }
  if (failed && cleanupFailed)
    throw new AggregateError([testFailure, cleanupFailure], 'Fixture assertion and cleanup failed');
  if (failed) throw testFailure;
  if (cleanupFailed) throw cleanupFailure;
}

test('protected HTTP lifecycle requires token; never-provisioned removal preserves source and data', async () => {
  await fixture('protected', TOKEN, async ({ call, root, home }) => {
    const auth = { 'x-pockethost-node-owner': TOKEN };
    assert.equal((await call('/owner-session')).body.authorized, false);
    assert.equal((await call('/', { name: 'Denied' })).status, 403);
    const created = await call('/', { name: 'Protected fixture' }, auth);
    assert.equal(created.status, 201);
    const p = created.body.project;
    assert.equal((await call('/' + p.id + '/remove', approval(p))).status, 403);
    assert.equal(
      (await call('/' + p.id + '/remove', { ...approval(p), expectedRevision: 1 }, auth)).status,
      409,
    );
    const data = path.join(home, '.local/state/pockethost/node-project-data', p.id);
    mkdirSync(data, { recursive: true, mode: 0o700 });
    writeFileSync(path.join(data, 'keep.txt'), 'keep', { mode: 0o600 });
    const removed = await call('/' + p.id + '/remove', approval(p), auth);
    assert.deepEqual(removed, {
      status: 200,
      body: { removed: true, id: p.id, filesRetained: true },
    });
    assert.deepEqual((await call('/')).body.projects, []);
    assert.equal(existsSync(path.join(root, p.id)), false);
    assert.equal(existsSync(path.join(root + '-retired', p.id, 'project')), true);
    assert.equal(readFileSync(path.join(data, 'keep.txt'), 'utf8'), 'keep');
    assert.equal((await call('/' + p.id + '/remove', approval(p), auth)).status, 409);
    assert.equal((await call('/archived')).status, 403);
    const listing = await call('/archived', undefined, auth);
    assert.equal(listing.body.archives[0].id, p.id);
    const route = '/' + p.id;
    const details = await call(route + '/archive-revision', undefined, auth);
    assert.equal(details.status, 200);
    const restore = { approved: true, expectedRevision: details.body.revision };
    assert.equal((await call(route + '/restore-archive', restore)).status, 403);
    assert.equal((await call(route + '/restore-archive', restore, auth)).status, 200);
    assert.equal((await call('/')).body.projects[0].id, p.id);
    assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
    assert.equal(readFileSync(path.join(data, 'keep.txt'), 'utf8'), 'keep');
  });
});

test('trusted LAN HTTP mode needs no token but rejects wrong origin, missing intent and stale approval', async () => {
  await fixture('trusted-lan', '', async ({ call }) => {
    assert.deepEqual((await call('/owner-session')).body, {
      configured: false,
      authorized: true,
      mode: 'trusted-lan',
    });
    assert.equal((await call('/')).body.accessMode, 'trusted-lan');
    assert.equal(
      (await call('/', { name: 'Denied' }, { origin: 'https://foreign.invalid' })).status,
      403,
    );
    assert.equal((await call('/', { name: 'Denied' }, { 'x-pockethost-intent': '' })).status, 403);
    assert.equal(
      (await call('/', { name: 'Denied' }, { 'sec-fetch-site': 'cross-site' })).status,
      403,
    );
    const p = (await call('/', { name: 'Trusted fixture' })).body.project;
    assert.equal((await call('/' + p.id + '/remove', { approved: false })).status, 400);
    assert.equal((await call('/' + p.id + '/remove', approval(p))).status, 200);
    assert.deepEqual((await call('/')).body.projects, []);
  });
});

test(
  'isolated real runit HTTP E2E: deploy, stop/start, reject running deletion, retire stopped project',
  {
    skip: process.env.POCKETHOST_NODE_RUNIT_E2E !== '1',
    timeout: 180000,
  },
  async () => {
    assert.equal(process.platform, 'android');
    let runtime;
    let originPort;
    const publications = new QuickTunnelRegistry({
      kind: 'node',
      createSession: () =>
        new QuickTunnelSession({
          kind: 'node',
          resolveOwnedNode: (id) => runtime.publicationTarget(id),
          launch: (port) => {
            originPort = port;
            const child = new EventEmitter();
            Object.assign(child, {
              pid: 42,
              exitCode: null,
              signalCode: null,
              stdout: new PassThrough(),
              stderr: new PassThrough(),
            });
            child.kill = () => {
              queueMicrotask(() => child.emit('close'));
              return true;
            };
            setImmediate(() => child.stdout.write('https://node-fixture.trycloudflare.com\n'));
            return child;
          },
          probeHttps: async () => true,
        }),
    });
    await fixture(
      'trusted-lan',
      '',
      async ({ call, root, serviceRoot, logRoot, startSupervisor }) => {
        await startSupervisor();
        runtime = new NodeRunitHost(root, serviceRoot, logRoot);
        const created = await call('/', { name: 'Isolated runtime fixture' });
        assert.equal(created.status, 201, 'create: ' + JSON.stringify(created.body));
        const p = created.body.project;
        const staged = await call('/' + p.id + '/stage', {
          ...source,
          expectedCandidate: null,
          expectedRevision: 0,
        });
        assert.equal(staged.status, 200, 'stage: ' + JSON.stringify(staged.body));
        const project = staged.body.project;
        const release = project.candidateRelease;
        const deployed = await call('/' + p.id + '/deploy', { approved: true, release });
        assert.equal(deployed.status, 200, 'deploy: ' + JSON.stringify(deployed.body));
        assert.equal(deployed.body.runtime.state, 'running');
        assert.equal((await call('/' + p.id + '/health')).body.health.ready, true);
        const route = '/' + p.id;
        const target = await runtime.publicationTarget(p.id);
        assert.deepEqual(target, { projectId: p.id, port: deployed.body.runtime.port });
        const published = await call(route + '/publish-public', { approved: true });
        assert.equal(published.status, 200, 'publish: ' + JSON.stringify(published.body));
        let observed;
        for (let attempt = 0; attempt < 30; attempt++) {
          observed = (await call(route + '/publication')).body.publication;
          if (observed.reason === 'public-https-verified') break;
          await delay(50);
        }
        assert.equal(observed?.url, 'https://node-fixture.trycloudflare.com');
        assert.equal(observed?.reason, 'public-https-verified');
        const origin = 'http://127.0.0.1:' + originPort;
        const response = await fetch(origin, { signal: AbortSignal.timeout(7000) });
        assert.equal(await response.text(), 'fixture');
        const hidden = await fetch(origin + '/__pockethost/ready');
        assert.equal(hidden.status, 404);
        await hidden.text();
        assert.equal((await call(route + '/restart', { approved: true })).status, 409);
        assert.equal((await call('/' + p.id + '/remove', approval(project, release))).status, 409);
        // Simulate an out-of-band stop of this isolated fixture, not the live project.
        const stopped = spawnSync(
          PREFIX + '/bin/sv',
          ['-w', '20', 'stop', path.join(serviceRoot, nodeHostingUnitName(p.id))],
          { timeout: 25000 },
        );
        assert.equal(stopped.status, 0);
        const drift = (await call('/' + p.id + '/runtime')).body.runtime;
        assert.equal(drift.state, 'stopped');
        assert.equal(drift.desired, 'running');
        assert.equal(await runtime.publicationTarget(p.id), null);
        const refused = await fetch(origin, { signal: AbortSignal.timeout(7000) });
        assert.equal(refused.status, 503);
        await refused.text();
        const unpublished = await call(route + '/unpublish-public', { approved: true });
        assert.equal(unpublished.status, 200, 'unpublish: ' + JSON.stringify(unpublished.body));
        assert.equal(unpublished.body.publication.state, 'stopped');
        assert.equal((await call('/' + p.id + '/remove', approval(project, release))).status, 409);
        assert.equal(
          (await call('/' + p.id + '/stop', { approved: true })).body.runtime.state,
          'stopped',
        );
        assert.equal(
          (await call('/' + p.id + '/start', { approved: true })).body.runtime.state,
          'running',
        );
        assert.equal(
          (await call('/' + p.id + '/stop', { approved: true })).body.runtime.state,
          'stopped',
        );
        const removed = await call('/' + p.id + '/remove', approval(project, release));
        assert.equal(removed.status, 200, 'remove: ' + JSON.stringify(removed.body));
        assert.deepEqual((await call('/')).body.projects, []);
        const unit = nodeHostingUnitName(p.id);
        assert.equal(existsSync(path.join(serviceRoot, unit)), false);
        assert.equal(existsSync(path.join(logRoot, unit)), true);
        assert.equal(existsSync(path.join(root + '-retired', p.id, 'unit')), true);
        assert.equal(
          existsSync(
            path.join(root + '-retired', p.id, 'project', 'releases', release, 'server.mjs'),
          ),
          true,
        );
        assert.deepEqual(new NodeProjectHost(root).list(), []);
        assert.equal(
          new NodeRunitHost(root, serviceRoot, logRoot).registryProjection().projects.length,
          0,
        );
      },
      publications,
      true,
    );
  },
);

test('Node publication API protects reads and mutations, defaults off and blocks active removal', async () => {
  let active = false;
  let starts = 0;
  let stops = 0;
  const status = (siteId) => ({
    siteId,
    state: active ? 'url-assigned' : 'stopped',
    reason: active ? 'public-https-verified' : null,
    url: active ? 'https://node-fixture.trycloudflare.com' : null,
  });
  const publications = {
    status,
    statuses: () => [],
    start: () => {
      starts++;
      assert.fail('disabled publication must not launch');
    },
    stop: (id) => {
      stops++;
      active = false;
      return status(id);
    },
  };
  await fixture(
    'protected',
    TOKEN,
    async ({ call }) => {
      const auth = { 'x-pockethost-node-owner': TOKEN };
      const p = (await call('/', { name: 'Publication fixture' }, auth)).body.project;
      const route = '/' + p.id;
      assert.equal((await call('/publication')).status, 403);
      assert.equal((await call(route + '/publication')).status, 403);
      assert.equal((await call(route + '/publish-public', { approved: true })).status, 403);
      assert.equal((await call(route + '/publish-public', {}, auth)).status, 400);
      assert.equal((await call(route + '/publish-public', { approved: true }, auth)).status, 409);
      const read = await call(route + '/publication', undefined, auth);
      assert.deepEqual(read.body, {
        publication: status(p.id),
        enabled: false,
        named: { publications: [], enabled: false, tunnel: null },
      });
      assert.equal(starts, 0);
      active = true;
      assert.equal((await call(route + '/remove', approval(p), auth)).status, 409);
      assert.equal((await call(route + '/stop', { approved: true }, auth)).status, 409);
      assert.equal((await call(route + '/unpublish-public', { approved: true }, auth)).status, 200);
      assert.equal(stops, 1);
      assert.equal((await call(route + '/remove', approval(p), auth)).status, 200);
      assert.equal((await call(route + '/deletion-review')).status, 403);
      const review = await call(route + '/deletion-review', undefined, auth);
      assert.equal(review.status, 200);
      const deletion = { approved: true, name: p.name, expectedRevision: review.body.revision };
      assert.equal((await call(route + '/delete-archive', deletion, {}, 'DELETE')).status, 403);
      assert.equal(
        (
          await call(
            route + '/delete-archive',
            deletion,
            { ...auth, 'x-pockethost-intent': '' },
            'DELETE',
          )
        ).status,
        403,
      );
      assert.equal((await call(route + '/delete-archive', deletion, auth)).status, 404);
      assert.equal(
        (await call(route + '/delete-archive', { ...deletion, name: 'wrong' }, auth, 'DELETE'))
          .status,
        409,
      );
      assert.equal(
        (
          await call(
            route + '/delete-archive',
            { ...deletion, expectedRevision: 'stale' },
            auth,
            'DELETE',
          )
        ).status,
        409,
      );
      active = true;
      assert.equal((await call(route + '/delete-archive', deletion, auth, 'DELETE')).status, 409);
      active = false;
      assert.deepEqual(await call(route + '/delete-archive', deletion, auth, 'DELETE'), {
        status: 200,
        body: { deleted: p.id, revision: review.body.revision },
      });
      assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
    },
    publications,
  );
});

test('an unfinished Node request body does not occupy the mutation queue', async () => {
  await fixture('protected', TOKEN, async ({ call, handler }) => {
    const auth = { 'x-pockethost-node-owner': TOKEN };
    const slow = new PassThrough();
    const payload = JSON.stringify({ name: 'Slow fixture' });
    Object.assign(slow, {
      method: 'POST',
      url: '/',
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: '127.0.0.1:8787',
        origin: 'http://127.0.0.1:8787',
        'x-pockethost-intent': 'owned-node-project',
        'content-length': String(Buffer.byteLength(payload)),
        ...auth,
      },
    });
    let started;
    const reading = new Promise((resolve) => {
      started = resolve;
    });
    slow.setTimeout = (ms) => {
      if (ms > 0) started();
      return slow;
    };
    const response = {
      statusCode: 0,
      setHeader() {},
      end() {},
    };
    const pending = handler(slow, response);
    const timeout = Symbol('unfinished request blocked queue');
    let fast;
    try {
      assert.notEqual(await Promise.race([reading, delay(5000, timeout, { ref: false })]), timeout);
      slow.write(payload.slice(0, 5));
      fast = call('/', { name: 'Fast fixture' }, auth);
      const result = await Promise.race([fast, delay(5000, timeout, { ref: false })]);
      assert.notEqual(result, timeout);
      assert.equal(result.status, 201);
      assert.equal(response.statusCode, 0);
    } finally {
      slow.end(payload.slice(5));
      await pending;
      if (fast) await fast;
    }
    assert.equal(response.statusCode, 201);
    assert.deepEqual((await call('/')).body.projects.map((project) => project.name).sort(), [
      'Fast fixture',
      'Slow fixture',
    ]);
  });
});

test('provisioned Node archive API requires exact owner and publication admission; restores down-only', async () => {
  let published = false;
  const publications = {
    status: (siteId) => ({
      siteId,
      state: published ? 'url-assigned' : 'stopped',
      url: published ? 'https://node-fixture.trycloudflare.com' : null,
      reason: null,
    }),
    statuses: () => [],
  };
  await fixture(
    'protected',
    TOKEN,
    async ({ call, root, serviceRoot, logRoot, startSupervisor }) => {
      const auth = { 'x-pockethost-node-owner': TOKEN };
      const projects = new NodeProjectHost(root);
      const project = projects.create('Provisioned archive fixture');
      const id = project.id;
      const release = projects.stage(id, source).project.candidateRelease;
      const unit = nodeHostingUnitName(id);
      const folder = path.join(root, id);
      const archive = root + '-retired';
      const entry = path.join(archive, id);
      const retired = path.join(entry, 'unit');
      const logs = path.join(logRoot, unit);
      let port = null;
      for (let candidate = 19300; candidate < 19332; candidate++) {
        if (await portFree(candidate)) {
          port = candidate;
          break;
        }
      }
      assert.notEqual(port, null, 'isolated stopped fixture needs an unused port');
      for (const dir of [
        archive,
        entry,
        retired,
        path.join(retired, 'log'),
        path.join(retired, 'supervise'),
        path.join(retired, 'log/supervise'),
        logs,
      ])
        mkdirSync(dir, { mode: 0o700 });
      const state = {
        schema: 1,
        owner: 'pockethost-node-runit',
        projectId: id,
        unit,
        port,
        desired: 'stopped',
        activeRelease: release,
        lastGoodRelease: release,
        previousGoodRelease: null,
        process: null,
        readinessNonce: 'a'.repeat(48),
        history: [],
      };
      const put = (file, value, mode = 0o600) => writeFileSync(file, value, { mode });
      const run = runScript(path.join(folder, 'releases', release), port, state.readinessNonce);
      const log = nodeLogRun(logs);
      put(path.join(folder, '.pockethost-node-runtime.json'), JSON.stringify(state));
      put(path.join(retired, 'run'), run, 0o700);
      put(path.join(retired, 'log/run'), log, 0o700);
      put(path.join(retired, 'down'), '');
      put(
        path.join(retired, '.pockethost-node-unit.json'),
        JSON.stringify({
          schema: 1,
          owner: state.owner,
          projectId: id,
          unit,
          port,
          readinessNonce: state.readinessNonce,
          runDigest: digest(run),
          logDigest: digest(log),
        }),
      );
      for (const name of ['supervise/ok', 'log/supervise/ok'])
        assert.equal(spawnSync('mkfifo', [path.join(retired, name)]).status, 0);
      // A real svlogd log record is newline-terminated. On discovery the logger
      // may rename an existing current file to its timestamped rotation name.
      const retainedLine = 'fixture log\n';
      put(path.join(logs, 'current'), retainedLine);
      const retainedFile = lstatSync(path.join(logs, 'current'));
      const retainedDirectory = lstatSync(logs);
      renameSync(folder, path.join(entry, 'project'));
      const route = '/' + id;
      assert.equal((await call(route + '/archive-revision')).status, 403);
      const detail = await call(route + '/archive-revision', undefined, auth);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.state, 'attested-retained');
      const input = { approved: true, expectedRevision: detail.body.revision };
      assert.equal((await call(route + '/restore-archive', input)).status, 403);
      assert.equal(
        (await call(route + '/restore-archive', { ...input, expectedRevision: 'stale' }, auth))
          .status,
        409,
      );
      published = true;
      assert.equal((await call(route + '/restore-archive', input, auth)).status, 409);
      assert.equal(existsSync(folder), false);
      assert.equal(existsSync(path.join(serviceRoot, unit)), false);
      published = false;
      // Run only the isolated supervisor. The restored unit has a down marker;
      // no application process is started and no fixture port is bound by it.
      await startSupervisor();
      const restored = await call(route + '/restore-archive', input, auth);
      assert.equal(restored.status, 200, JSON.stringify(restored.body));
      assert.equal(restored.body.state, 'stopped');
      const current = (await call(route + '/runtime')).body.runtime;
      assert.equal(current.state, 'stopped');
      assert.equal(current.activeRelease, release);
      assert.equal(current.port, port);
      assert.equal(readFileSync(path.join(serviceRoot, unit, 'down'), 'utf8'), '');
      const afterLogs = lstatSync(logs);
      assert.equal(afterLogs.dev, retainedDirectory.dev);
      assert.equal(afterLogs.ino, retainedDirectory.ino);
      const logFiles = readdirSync(logs).filter(
        (name) => name === 'current' || /^@[a-f0-9]{24}\.[sut]$/.test(name),
      );
      assert.ok(logFiles.length > 0 && logFiles.length <= 20, 'bounded fixture log inventory');
      const retained = logFiles.some((name) => {
        const file = path.join(logs, name);
        const proof = lstatSync(file);
        return (
          proof.isFile() &&
          !proof.isSymbolicLink() &&
          proof.dev === retainedFile.dev &&
          proof.ino === retainedFile.ino &&
          readFileSync(file, 'utf8').includes(retainedLine)
        );
      });
      assert.ok(
        retained,
        'Original log inode and complete record must survive in current or rotation: ' +
          JSON.stringify(logFiles),
      );
      assert.equal(existsSync(entry), false);
      const backup = path.join(path.dirname(root), 'independent.snapshot');
      writeFileSync(backup, 'fixture backup', { mode: 0o600 });
      const archiveApproval = approval(projects.inspect(id), release);
      published = true;
      assert.equal((await call(route + '/remove', archiveApproval, auth)).status, 409);
      published = false;
      assert.equal(existsSync(folder), true);
      const archived = await call(route + '/remove', archiveApproval, auth);
      assert.deepEqual(archived, {
        status: 200,
        body: { removed: true, id, filesRetained: true },
      });
      assert.equal(existsSync(folder), false);
      assert.equal(existsSync(path.join(serviceRoot, unit)), false);
      assert.equal(existsSync(path.join(entry, 'project')), true);
      assert.equal(existsSync(logs), true);
      const archiveRow = (await call('/archived', undefined, auth)).body.archives[0];
      assert.equal(archiveRow.id, id);
      assert.equal(archiveRow.layout, 'provisioned');
      assert.equal(archiveRow.state, 'retained');
      assert.equal(
        inspectArchiveDeletion(nodeArchiveContext(root, { serviceRoot, logRoot }), id).state,
        'reviewed-retained',
      );
      const deletionReview = await call(route + '/deletion-review', undefined, auth);
      assert.equal(deletionReview.status, 200, JSON.stringify(deletionReview.body));
      assert.equal(deletionReview.body.state, 'reviewed-retained');
      const deletion = {
        approved: true,
        name: project.name,
        expectedRevision: deletionReview.body.revision,
      };
      assert.equal((await call(route + '/delete-archive', deletion, {}, 'DELETE')).status, 403);
      assert.equal(
        (
          await call(
            route + '/delete-archive',
            { ...deletion, expectedRevision: 'stale' },
            auth,
            'DELETE',
          )
        ).status,
        409,
      );
      published = true;
      assert.equal((await call(route + '/delete-archive', deletion, auth, 'DELETE')).status, 409);
      published = false;
      assert.equal(existsSync(entry), true);
      const deleted = await call(route + '/delete-archive', deletion, auth, 'DELETE');
      assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
      assert.deepEqual(deleted.body, { deleted: id, revision: deletion.expectedRevision });
      assert.equal(existsSync(entry), false);
      assert.equal(existsSync(logs), false);
      assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
      assert.equal(readFileSync(backup, 'utf8'), 'fixture backup');
    },
    publications,
  );
});

test('Node direct draft deletion API requires owner, publication admission and exact revision', async () => {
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
  await fixture(
    'protected',
    TOKEN,
    async ({ call, root, home }) => {
      const auth = { 'x-pockethost-node-owner': TOKEN };
      const created = await call('/', { name: 'Direct deletion fixture' }, auth);
      assert.equal(created.status, 201);
      const p = created.body.project;
      const route = '/' + p.id;
      const backup = path.join(home, 'independent.snapshot');
      writeFileSync(backup, 'fixture backup', { mode: 0o600 });
      assert.equal((await call(route + '/project-deletion-review')).status, 403);
      const review = await call(route + '/project-deletion-review', undefined, auth);
      assert.equal(review.status, 200);
      const approval = { approved: true, name: p.name, expectedRevision: review.body.revision };
      assert.equal((await call(route + '/delete-project', approval, {}, 'DELETE')).status, 403);
      assert.equal(
        (
          await call(
            route + '/delete-project',
            approval,
            { ...auth, origin: 'https://foreign.invalid' },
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
            auth,
            'DELETE',
          )
        ).status,
        409,
      );
      published = true;
      assert.equal((await call(route + '/delete-project', approval, auth, 'DELETE')).status, 409);
      assert.equal(existsSync(path.join(root, p.id)), true);
      published = false;
      assert.deepEqual(await call(route + '/delete-project', approval, auth, 'DELETE'), {
        status: 200,
        body: { deleted: p.id, revision: review.body.revision },
      });
      assert.equal(existsSync(path.join(root, p.id)), false);
      assert.deepEqual((await call('/archived', undefined, auth)).body.archives, []);
      assert.equal(readFileSync(backup, 'utf8'), 'fixture backup');
    },
    publications,
  );
});
