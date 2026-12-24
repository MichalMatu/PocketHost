import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { EventEmitter } from 'node:events';
import { createServer as createSocket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ownedSiteFleetApi } from '../../apps/admin/plugins/site-fleet-api.ts';
import { networkAccessApi } from '../../apps/admin/plugins/network-access-api.ts';
import { createLanControl } from '../../src/modules/host/lan-control.mjs';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { QuickTunnelRegistry } from '../../src/modules/host/quick-tunnel-session.mjs';

async function withApi(plugin, route, run) {
  let handler;
  const server = createServer((req, res) => {
    assert(req.url.startsWith(route));
    req.url = req.url.slice(route.length) || '/';
    Promise.resolve(handler(req, res)).catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });
  plugin.configureServer({
    httpServer: server,
    config: { logger: { error() {} } },
    middlewares: {
      use(prefix, fn) {
        assert.equal(prefix, route);
        assert.equal(handler, undefined);
        handler = fn;
      },
    },
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  const call = (url = '/', method = 'GET', headers = {}, body) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          path: route + url,
          method,
          headers: {
            host: '127.0.0.1:8787',
            connection: 'close',
            ...(body === undefined ? {} : { 'content-length': Buffer.byteLength(body) }),
            ...headers,
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.once('error', reject);
          res.once('end', () => {
            const bytes = Buffer.concat(chunks);
            resolve({ status: res.statusCode, headers: res.headers, bytes });
          });
        },
      );
      req.once('error', reject);
      req.setTimeout(5000, () => req.destroy(new Error('fixture timeout')));
      req.end(body);
    });
  try {
    await run(call);
  } finally {
    await new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

function json(result) {
  return JSON.parse(result.bytes.toString('utf8'));
}

const emptyNamed = { publications: [], enabled: true, tunnel: null };
const readNamedFixture = async (kind, enabled) => {
  assert.equal(kind, 'site');
  assert.equal(enabled, true);
  return emptyNamed;
};

function flags(t, enabled) {
  for (const key of ['POCKETHOST_ENABLE_OWNED_SITE_DEV', 'POCKETHOST_ENABLE_USER_SITES_DEV']) {
    const old = process.env[key];
    process.env[key] = enabled ? '1' : '0';
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
}

test('disabled hosting registers the fleet route without creating a fleet', async (t) => {
  flags(t, false);
  const plugin = ownedSiteFleetApi(() => {
    throw Error('disabled fleet must never be created');
  });
  await withApi(plugin, '/api/v1/sites', async (call) => {
    assert.equal((await call()).status, 404);
    assert.equal((await call('/', 'GET', { host: 'foreign.test' })).status, 403);
  });
});

test('static API creates, publishes, rolls back and removes only a temporary fixture', async (t) => {
  flags(t, true);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-s4d-api-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const socket = createSocket();
  await new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', resolve);
  });
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const fleet = new SiteFleetHost(path.join(tmp, 'managed'), port);
  const events = [];
  const plugin = ownedSiteFleetApi(
    () => fleet,
    (event) => events.push(event),
    () => new QuickTunnelRegistry(),
  );
  const intent = {
    origin: 'http://127.0.0.1:8787',
    'x-pockethost-intent': 'owned-sites',
    'content-type': 'application/json',
  };
  const bundle = (value) =>
    JSON.stringify({
      files: [{ name: 'index.html', base64: Buffer.from(value).toString('base64') }],
    });
  await withApi(plugin, '/api/v1/sites', async (call) => {
    assert.deepEqual(json(await call()), { sites: [] });
    assert.equal((await call('/', 'POST', {}, '{"name":"Fixture"}')).status, 403);
    assert.deepEqual(json(await call()), { sites: [] });
    const created = await call('/', 'POST', intent, '{"name":"Fixture"}');
    assert.equal(created.status, 201);
    const id = json(created).site.id;
    const target = '/' + id;
    const recovery = target + '/recovery-settings';
    const initial = json(await call(recovery)).recovery;
    assert.equal(initial.desired, 'stopped');
    assert.equal(initial.restoreOnBoot, false);
    const change = JSON.stringify({
      expectedRevision: initial.revision,
      restoreOnBoot: true,
      restartOnCrash: false,
    });
    assert.equal((await call(recovery, 'POST', {}, change)).status, 403);
    const saved = await call(recovery, 'POST', intent, change);
    assert.equal(saved.status, 200);
    assert.equal(json(saved).recovery.desired, 'stopped');
    assert.equal(json(saved).recovery.restoreOnBoot, true);
    assert.equal((await call(recovery, 'POST', intent, change)).status, 409);
    assert.deepEqual(json(await call(recovery)), json(saved));
    assert.equal(fleet.inspect(id).state, 'stopped');
    const published = await call(target + '/deploy', 'PUT', intent, bundle('<h1>one</h1>'));
    assert.equal(published.status, 200);
    const first = json(published).site;
    assert.equal(
      (await call(target + '/deploy', 'PUT', intent, bundle('<h1>two</h1>'))).status,
      200,
    );
    const rolled = await call(target + '/rollback', 'POST', intent);
    assert.equal(rolled.status, 200);
    assert.equal(json(rolled).site.activeRelease, first.activeRelease);
    const exported = await call(target + '/export');
    assert.equal(exported.status, 200);
    assert.equal(exported.headers['content-type'], 'application/zip');
    assert.equal(Number(exported.headers['content-length']), exported.bytes.length);
    const current = json(await call(target)).site;
    const snapshot = JSON.stringify({
      activeRelease: current.activeRelease,
      releases: current.releases,
    });
    const removed = await call(target, 'DELETE', intent, snapshot);
    assert.equal(removed.status, 200);
    assert.deepEqual(json(removed), { deleted: id });
    assert.deepEqual(json(await call()), { sites: [] });
    assert.deepEqual(events, [
      'owned-release-published',
      'owned-release-published',
      'owned-release-rolled-back',
    ]);
  });
});

test('LAN adapter preserves intent, confirmed loopback disable and owned-only listener lifecycle', async () => {
  const calls = [];
  const interfaces = () => [{ name: 'wlan0', address: '192.168.0.100' }];
  const control = createLanControl({
    interfaces,
    start: async (bind) => {
      calls.push('start:' + bind);
      return { close: async () => calls.push('close') };
    },
  });
  const plugin = networkAccessApi({
    autoStart: false,
    createController: () => control,
    interfaces,
  });
  await withApi(plugin, '/api/v1/network-access', async (call) => {
    assert.equal(json(await call()).enabled, false);
    assert.equal((await call('/enable', 'POST')).status, 403);
    assert.deepEqual(calls, []);
    const intent = {
      origin: 'http://127.0.0.1:8787',
      'x-pockethost-intent': 'lan-control',
      'x-pockethost-lan-bind': '192.168.0.100',
      'content-length': '0',
    };
    const denied = await call('/enable', 'POST', { ...intent, 'x-pockethost-lan-proxy': '1' });
    assert.equal(denied.status, 403);
    assert.equal(json(denied).error, 'network-binding-requires-local-control');
    assert.equal(json(await call()).enabled, false);
    assert.deepEqual(calls, []);
    assert.equal((await call('/enable', 'POST', intent)).status, 200);
    assert.equal(json(await call()).enabled, true);
    assert.equal(json(await call('/disable', 'POST', intent)).enabled, false);
    assert.equal(json(await call()).enabled, false);
    assert.deepEqual(calls, ['start:192.168.0.100', 'close']);
  });
  assert.deepEqual(calls, ['start:192.168.0.100', 'close']);
});

test('public static publication requires separate intent and verified running site', async (t) => {
  flags(t, true);
  const id = 'site-' + 'a'.repeat(32);
  const calls = [];
  let ready = false;
  const second = 'site-' + 'b'.repeat(32);
  const states = new Map();
  const stopped = (siteId = null) => ({ siteId, state: 'stopped', url: null, reason: null });
  const publication = {
    status: (siteId) => {
      if (siteId) return states.get(siteId) ?? stopped(siteId);
      return [...states.values()].find((item) => item.state !== 'stopped') ?? stopped();
    },
    statuses: () => [...states.values()],
    start: async (siteId) => {
      calls.push('start:' + siteId);
      const state = {
        siteId,
        state: 'url-assigned',
        url:
          siteId === id ? 'https://fixture.trycloudflare.com' : 'https://second.trycloudflare.com',
        reason: null,
      };
      states.set(siteId, state);
      return state;
    },
    stop: async (siteId) => {
      if (states.get(siteId)?.state !== 'url-assigned') throw Error('foreign');
      calls.push('stop:' + siteId);
      const state = stopped(siteId);
      states.set(siteId, state);
      return state;
    },
  };
  const fleet = {
    inspect: (siteId) => {
      assert([id, second].includes(siteId));
      return { name: siteId === id ? 'First' : 'Second', state: ready ? 'running' : 'stopped' };
    },
    health: async () => ready,
    stop: async () => {
      calls.push('site-stop');
      return { state: 'stopped' };
    },
  };
  const plugin = ownedSiteFleetApi(
    () => fleet,
    () => {},
    () => publication,
    readNamedFixture,
  );
  const intent = {
    origin: 'http://127.0.0.1:8787',
    'x-pockethost-intent': 'public-static',
  };
  await withApi(plugin, '/api/v1/sites', async (call) => {
    const route = '/' + id;
    assert.deepEqual(json(await call('/publication')), { publication: stopped() });
    assert.deepEqual(json(await call(route + '/publication')), {
      publication: stopped(id),
      named: emptyNamed,
    });
    assert.equal((await call(route + '/publish-public', 'POST')).status, 403);
    assert.equal((await call(route + '/publish-public?port=8787', 'POST', intent)).status, 403);
    assert.equal((await call(route + '/publish-public', 'POST', intent, '{}')).status, 403);
    assert.equal((await call(route + '/publish-public', 'POST', intent)).status, 409);
    assert.deepEqual(calls, []);
    ready = true;
    assert.equal((await call(route + '/publish-public', 'POST', intent)).status, 200);
    assert.equal(
      json(await call('/publication')).publication.url,
      'https://fixture.trycloudflare.com',
    );
    const secondRoute = '/' + second;
    assert.equal((await call(secondRoute + '/publish-public', 'POST', intent)).status, 200);
    assert.equal(
      json(await call(secondRoute + '/publication')).publication.url,
      'https://second.trycloudflare.com',
    );
    const overview = json(await call('/publications'));
    assert.equal(overview.limit, 64);
    assert.deepEqual(overview.named, emptyNamed);
    assert.deepEqual(
      overview.publications.map((item) => item.siteName),
      ['First', 'Second'],
    );
    const siteIntent = { ...intent, 'x-pockethost-intent': 'owned-sites' };
    for (const target of [route, secondRoute]) {
      for (const action of ['stop', 'restart']) {
        const denied = await call(target + '/' + action, 'POST', siteIntent);
        assert.equal(denied.status, 409);
        assert.deepEqual(json(denied), { error: 'active-publication' });
      }
    }
    assert.equal((await call(route + '/unpublish-public', 'POST', intent)).status, 200);
    assert.equal(json(await call('/publication')).publication.siteId, second);
    assert.equal((await call(route + '/stop', 'POST', siteIntent)).status, 200);
    assert.equal((await call(secondRoute + '/stop', 'POST', siteIntent)).status, 409);
    assert.equal((await call(secondRoute + '/unpublish-public', 'POST', intent)).status, 200);
    assert.equal(json(await call('/publication')).publication.state, 'stopped');
    assert.deepEqual(calls, [
      'start:' + id,
      'start:' + second,
      'stop:' + id,
      'site-stop',
      'stop:' + second,
    ]);
  });
});

test('closing and reopening the panel does not stop or recreate an active publication', async (t) => {
  flags(t, true);
  const id = 'site-' + 'a'.repeat(32);
  const active = {
    siteId: id,
    state: 'url-assigned',
    url: 'https://fixture.trycloudflare.com',
    reason: 'public-https-verified',
  };
  const publication = {
    status: async () => active,
    statuses: async () => [active],
    start: async () => assert.fail('panel must not publish on startup'),
    stop: async () => assert.fail('panel must not stop on shutdown'),
  };
  const plugin = () =>
    ownedSiteFleetApi(
      () => ({ inspect: () => ({ name: 'Fixture' }) }),
      () => {},
      () => publication,
      readNamedFixture,
    );
  for (let i = 0; i < 2; i++) {
    await withApi(plugin(), '/api/v1/sites', async (call) => {
      assert.deepEqual(json(await call('/' + id + '/publication')), {
        publication: active,
        named: emptyNamed,
      });
      assert.deepEqual(json(await call('/publications')), {
        publications: [{ ...active, siteName: 'Fixture' }],
        limit: 64,
        named: emptyNamed,
      });
    });
  }
});

function lanAdapterFixture(control, interfaces, autoStart = false) {
  const events = new EventEmitter();
  const errors = [];
  let handler;
  networkAccessApi({ autoStart, createController: () => control, interfaces }).configureServer({
    httpServer: events,
    config: { logger: { error: (message) => errors.push(message) } },
    middlewares: {
      use(_route, callback) {
        handler = callback;
      },
    },
  });
  const call = (url, proxied = false) => {
    const response = Object.assign(new EventEmitter(), {
      statusCode: 200,
      setHeader() {},
      end(body) {
        this.body = JSON.parse(body);
      },
    });
    const pending = handler(
      {
        url,
        method: url === '/' ? 'GET' : 'POST',
        socket: { remoteAddress: '127.0.0.1' },
        headers: {
          host: '127.0.0.1:8787',
          origin: 'http://127.0.0.1:8787',
          'x-pockethost-intent': 'lan-control',
          'x-pockethost-lan-bind': '192.168.0.100',
          ...(proxied ? { 'x-pockethost-lan-proxy': '1' } : {}),
        },
      },
      response,
    );
    return { response, pending };
  };
  return { events, errors, call };
}

test('LAN direct disable reports close failure, proxied disable only acknowledges acceptance', async () => {
  const interfaces = () => [{ name: 'wlan0', address: '192.168.0.100' }];
  let closes = 0;
  let fail = true;
  const control = createLanControl({
    interfaces,
    start: async () => ({
      close: async () => {
        closes++;
        if (fail) throw new Error('fixture close failed');
      },
    }),
  });
  await control.enable('192.168.0.100');
  const { call, errors } = lanAdapterFixture(control, interfaces);
  const direct = call('/disable');
  await direct.pending;
  assert.equal(direct.response.statusCode, 409);
  assert.equal(control.status().enabled, true);
  const accepted = call('/disable', true);
  await accepted.pending;
  assert.equal(accepted.response.statusCode, 202);
  assert.equal(accepted.response.body.enabled, true);
  assert.equal(closes, 1);
  const overlap = call('/enable');
  await overlap.pending;
  assert.equal(overlap.response.statusCode, 409);
  accepted.response.emit('finish');
  accepted.response.emit('close');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(closes, 2);
  assert.deepEqual(errors, ['PocketHost owned LAN disable failed']);
  const observed = call('/');
  await observed.pending;
  assert.equal(observed.response.body.enabled, true);
  assert.equal(observed.response.body.health.lastError, 'owned-disable-failed');
  fail = false;
  const retry = call('/disable');
  await retry.pending;
  assert.equal(retry.response.statusCode, 200);
  assert.equal(retry.response.body.enabled, false);
  assert.equal(closes, 3);
});

test('LAN panel close waits for owned startup and refuses new mutations', async () => {
  const interfaces = () => [{ name: 'wlan0', address: '192.168.0.100' }];
  let ready;
  let closes = 0;
  const control = createLanControl({
    interfaces,
    start: () =>
      new Promise((resolve) => {
        ready = resolve;
      }),
  });
  const { events, call, errors } = lanAdapterFixture(control, interfaces);
  const start = call('/enable');
  await Promise.resolve();
  events.emit('close');
  const rejected = call('/enable');
  await rejected.pending;
  assert.equal(rejected.response.statusCode, 409);
  assert.equal(closes, 0);
  ready({
    close: async () => {
      closes++;
    },
  });
  await start.pending;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(closes, 1);
  assert.equal(control.status().enabled, false);
  assert.deepEqual(errors, []);
});

test('Static archive API preserves versions, restores stopped, and deletes only confirmed archive', async (t) => {
  flags(t, true);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-hlc-static-api-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const socket = createSocket();
  await new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', resolve);
  });
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const fleet = new SiteFleetHost(path.join(tmp, 'managed'), port);
  const plugin = ownedSiteFleetApi(
    () => fleet,
    () => {},
    () => new QuickTunnelRegistry(),
  );
  const intent = {
    origin: 'http://127.0.0.1:8787',
    'x-pockethost-intent': 'owned-sites',
    'content-type': 'application/json',
  };
  await withApi(plugin, '/api/v1/sites', async (call) => {
    const id = json(await call('/', 'POST', intent, '{"name":"Archive fixture"}')).site.id;
    const target = '/' + id;
    const bundle = JSON.stringify({
      files: [{ name: 'index.html', base64: Buffer.from('<h1>fixture</h1>').toString('base64') }],
    });
    assert.equal((await call(target + '/deploy', 'PUT', intent, bundle)).status, 200);
    const revision = json(await call(target + '/retirement-revision')).revision;
    const approval = JSON.stringify({ approved: true, expectedRevision: revision });
    assert.equal((await call(target + '/archive', 'POST', {}, approval)).status, 403);
    assert.equal((await call(target + '/archive', 'POST', intent, '{}')).status, 409);
    assert.equal((await call(target + '/archive', 'POST', intent, approval)).status, 200);
    assert.deepEqual(json(await call()), { sites: [] });
    const retained = json(await call('/archived')).archives[0];
    assert.equal(retained.id, id);
    assert.equal(retained.releases, 1);
    const restored = await call(target + '/restore-archive', 'POST', intent, approval);
    assert.equal(restored.status, 200);
    assert.equal(json(restored).site.state, 'stopped');
    assert.equal(json(restored).site.activeRelease, retained.activeRelease);
    assert.equal((await call(target + '/archive', 'POST', intent, approval)).status, 200);
    const other = json(await call('/', 'POST', intent, '{"name":"Other fixture"}')).site;
    assert.equal(other.port, retained.port);
    const reviewResponse = await call(target + '/deletion-review');
    assert.equal(reviewResponse.status, 200);
    const deletionReview = json(reviewResponse);
    assert.equal(deletionReview.id, id);
    assert.equal(deletionReview.name, retained.name);
    assert.equal(deletionReview.state, 'reviewed-retained');
    assert.match(deletionReview.revision, /^[a-f0-9]{64}$/);
    const stale = JSON.stringify({
      approved: true,
      expectedRevision: revision,
      name: retained.name,
    });
    assert.equal((await call(target + '/delete-archive', 'DELETE', intent, stale)).status, 409);
    const wrong = JSON.stringify({
      approved: true,
      expectedRevision: deletionReview.revision,
      name: 'Other fixture',
    });
    assert.equal((await call(target + '/delete-archive', 'DELETE', intent, wrong)).status, 409);
    const deletion = JSON.stringify({
      approved: true,
      expectedRevision: deletionReview.revision,
      name: retained.name,
    });
    const deleted = await call(target + '/delete-archive', 'DELETE', intent, deletion);
    assert.equal(deleted.status, 200);
    assert.deepEqual(json(deleted), { deleted: id, revision: deletionReview.revision });
    assert.deepEqual(json(await call('/archived')), { archives: [] });
    assert.equal(json(await call()).sites[0].id, other.id);
  });
});

test('first static import pins its optional LAN start and retains the import if Start is refused', async (t) => {
  flags(t, true);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-static-first-start-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  class SiteWithRefusedStart extends SiteFleetHost {
    starts = [];
    async start(id, expectedRelease) {
      this.starts.push({ id, expectedRelease });
      throw new Error('test fixture refuses startup');
    }
  }
  const fleet = new SiteWithRefusedStart(path.join(tmp, 'managed'), 19080);
  const plugin = ownedSiteFleetApi(
    () => fleet,
    () => {},
    () => new QuickTunnelRegistry(),
  );
  const intent = {
    origin: 'http://127.0.0.1:8787',
    'x-pockethost-intent': 'owned-sites',
    'content-type': 'application/json',
  };
  const bundle = JSON.stringify({
    files: [{ name: 'index.html', base64: Buffer.from('<h1>Fixture</h1>').toString('base64') }],
  });
  await withApi(plugin, '/api/v1/sites', async (call) => {
    const refused = await call('/import?name=Invalid&start=1&start=1', 'POST', intent, bundle);
    assert.equal(refused.status, 400);
    assert.deepEqual(json(await call('/')).sites, []);
    const staged = await call('/import?name=Staged%20fixture', 'POST', intent, bundle);
    assert.equal(staged.status, 201);
    assert.deepEqual(fleet.starts, []);
    const result = await call('/import?name=Started%20fixture&start=1', 'POST', intent, bundle);
    assert.equal(result.status, 201);
    const { site } = json(result);
    assert.equal(site.state, 'stopped');
    assert.match(site.activeRelease, /^r-[a-f0-9]{32}$/);
    assert.deepEqual(fleet.starts, [{ id: site.id, expectedRelease: site.activeRelease }]);
    assert.equal(json(await call('/' + site.id)).site.activeRelease, site.activeRelease);
    assert.equal(json(await call('/')).sites.length, 2);
  });
});

test('GitHub static import creates only after pinned validation; failed start keeps the same release', async (t) => {
  flags(t, true);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-static-github-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const fleet = new SiteFleetHost(path.join(tmp, 'managed'), 19880);
  const calls = [];
  let started;
  fleet.start = async (id, release) => {
    started = { id, release };
    throw new Error('fixture already owns this port');
  };
  let duringRead = async () => {};
  const plugin = ownedSiteFleetApi(
    () => fleet,
    () => {},
    () => new QuickTunnelRegistry(),
    readNamedFixture,
    async (repository, commit, directory, digest) => {
      calls.push({ repository, commit, directory, digest });
      if (digest === 'a'.repeat(64)) throw new RangeError('stale fixture');
      await duringRead();
      return [{ name: 'index.html', bytes: Buffer.from('<p>Fixture</p>') }];
    },
  );
  const intent = {
    origin: 'http://127.0.0.1:8787',
    'x-pockethost-intent': 'owned-sites',
    'content-type': 'application/json',
  };
  const input = {
    name: 'Pinned fixture',
    repository: 'fixture/site',
    commit: 'a'.repeat(40),
    directory: 'docs',
    digest: 'b'.repeat(64),
    start: true,
  };
  await withApi(plugin, '/api/v1/sites', async (call) => {
    assert.equal((await call('/import-github', 'POST', {}, JSON.stringify(input))).status, 403);
    assert.equal(
      (await call('/import-github?extra=1', 'POST', intent, JSON.stringify(input))).status,
      400,
    );
    assert.equal(calls.length, 0);
    const stale = JSON.stringify({ ...input, digest: 'a'.repeat(64) });
    assert.equal((await call('/import-github', 'POST', intent, stale)).status, 400);
    assert.deepEqual(json(await call()), { sites: [] });
    const good = await call('/import-github', 'POST', intent, JSON.stringify(input));
    assert.equal(good.status, 201);
    const site = json(good).site;
    assert.equal(site.state, 'stopped');
    assert.ok(site.activeRelease);
    assert.deepEqual(started, { id: site.id, release: site.activeRelease });
    assert.equal(json(await call()).sites.length, 1);
    assert.deepEqual(calls.at(-1), {
      repository: input.repository,
      commit: input.commit,
      directory: input.directory,
      digest: input.digest,
    });
    const releaseInput = {
      repository: input.repository,
      commit: 'c'.repeat(40),
      directory: input.directory,
      digest: input.digest,
      expectedRelease: site.activeRelease,
      expectedState: 'stopped',
    };
    const route = '/' + site.id + '/deploy-github';
    assert.equal((await call(route, 'POST', {}, JSON.stringify(releaseInput))).status, 403);
    const updated = await call(route, 'POST', intent, JSON.stringify(releaseInput));
    assert.equal(updated.status, 200);
    const next = json(updated).site;
    assert.equal(next.id, site.id);
    assert.equal(next.state, 'stopped');
    assert.equal(next.previousRelease, site.activeRelease);
    assert.notEqual(next.activeRelease, site.activeRelease);
    assert.equal(json(await call()).sites.length, 1);
    const recoveryRead = await call('/' + site.id);
    assert.equal(json(recoveryRead).site.activeRelease, next.activeRelease);
    assert.equal((await call(route, 'POST', intent, JSON.stringify(releaseInput))).status, 409);
    assert.equal(json(await call('/' + site.id)).site.activeRelease, next.activeRelease);
    let external;
    duringRead = async () => {
      external = await fleet.deploy(site.id, [
        { name: 'index.html', bytes: Buffer.from('<p>Separate release</p>') },
      ]);
    };
    const racing = { ...releaseInput, expectedRelease: next.activeRelease };
    assert.equal((await call(route, 'POST', intent, JSON.stringify(racing))).status, 409);
    assert.ok(external);
    assert.equal(json(await call('/' + site.id)).site.activeRelease, external.activeRelease);
    assert.equal(json(await call('/' + site.id)).site.releases, 3);
  });
});
