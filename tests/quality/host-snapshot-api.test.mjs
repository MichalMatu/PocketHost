import assert from 'node:assert/strict';
import { createRemotePanelAuthBoundary } from '../../src/modules/host/panel-auth-http.ts';
import { bindVerifiedPanelOwnerMount } from '../../src/modules/host/panel-owner-mount.ts';
import { readHostSnapshot } from '../../src/modules/host/host-snapshot.ts';
import test from 'node:test';
import { termuxReadOnlyApi } from '../../apps/admin/plugins/host-snapshot-api.ts';

function fixture(readSnapshot) {
  let handler;
  const plugin = termuxReadOnlyApi(readSnapshot);
  assert.equal(plugin.name, 'pockethost-read-only-host');
  assert.equal(plugin.apply, 'serve');
  plugin.configureServer({
    middlewares: {
      use(route, callback) {
        assert.equal(route, '/api/v1/host/snapshot');
        assert.equal(handler, undefined);
        handler = callback;
      },
    },
  });
  assert.equal(typeof handler, 'function');
  return (changes = {}) => {
    const headers = new Map();
    let body;
    let ended = 0;
    const request = {
      method: 'GET',
      url: '/',
      headers: { host: '127.0.0.1:8787' },
      socket: { remoteAddress: '127.0.0.1' },
      ...changes,
    };
    const response = {
      statusCode: 0,
      setHeader(name, value) {
        headers.set(name.toLowerCase(), value);
      },
      end(value) {
        body = value;
        ended++;
      },
    };
    handler(request, response);
    assert.equal(ended, 1);
    return { status: response.statusCode, headers, body };
  };
}

test('snapshot API preserves both allowed loopback hosts and query routing', () => {
  let calls = 0;
  const payload = { version: 1, mode: 'read-only', services: [] };
  const request = fixture(() => {
    calls++;
    return payload;
  });
  for (const host of ['127.0.0.1:8787', 'localhost:8787']) {
    const result = request({
      url: '/?scope=monitoring',
      headers: { host, origin: 'http://' + host },
      socket: { remoteAddress: '::ffff:127.0.0.1' },
    });
    assert.equal(result.status, 200);
    assert.deepEqual(JSON.parse(result.body), payload);
    assert.equal(result.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(result.headers.get('content-security-policy'), "default-src 'none'");
  }
  assert.equal(calls, 2);
});

test('snapshot API rejects foreign peers, hosts, origins, methods and subpaths before probing', () => {
  let calls = 0;
  const request = fixture(() => {
    calls++;
    throw new Error('unexpected observation');
  });
  const allowed = { host: '127.0.0.1:8787' };
  const cases = [
    [{ headers: { host: 'example.test' } }, 403],
    [{ headers: { ...allowed, origin: 'https://example.test' } }, 403],
    [{ headers: { ...allowed, 'sec-fetch-site': 'cross-site' } }, 403],
    [{ socket: { remoteAddress: '192.0.2.1' } }, 403],
    [{ url: '/missing' }, 404],
    [{ method: 'POST' }, 405],
    [{ method: 'HEAD' }, 405],
  ];
  for (const [changes, status] of cases) {
    const result = request(changes);
    assert.equal(result.status, status);
    assert.equal(result.body, undefined);
    if (status === 405) assert.equal(result.headers.get('allow'), 'GET');
  }
  assert.equal(calls, 0);
});

test('snapshot API preserves unavailable response without exposing probe error', () => {
  const request = fixture(() => {
    throw new Error('private probe error');
  });
  const result = request();
  assert.equal(result.status, 503);
  assert.equal(result.body, undefined);
});

test('native Dashboard snapshot preserves protected admission and the same owner data', async () => {
  const origin = 'https://panel.example.test';
  const mount = '/api/v1/host/snapshot';
  const token = 'a'.repeat(64);
  const cookie = 'pockethost_panel_session=' + token;
  const auth = {
    state: () => 'configured',
    authenticate: (value, _touch, mode) =>
      mode === 'remote' && value === token ? { username: 'fixture' } : null,
  };
  const boundary = createRemotePanelAuthBoundary(auth, {
    origin,
    verifiedIngress: async (req) => req.headers['x-fixture-admitted'] === 'yes',
  });
  const services = [
    { name: 'fixture-running-service', state: 'running' },
    { name: 'fixture-stopped-service', state: 'stopped' },
    { name: 'fixture-unknown-service', state: 'unknown' },
  ];
  const storage = { totalMiB: 4096, availableMiB: 1024 };
  const observedAt = '2026-12-20T12:00:00.000Z';
  let probes = 0;
  let native;
  termuxReadOnlyApi(() => {
    probes++;
    return readHostSnapshot(
      () => services,
      () => observedAt,
      () => storage,
    );
  }).configureServer({
    middlewares: {
      use(path, handler) {
        assert.equal(path, mount);
        native = handler;
      },
    },
  });
  assert.equal(typeof native, 'function');
  const nativeMount = bindVerifiedPanelOwnerMount(mount, native);

  async function send({
    admitted = true,
    session = true,
    method = 'GET',
    host = 'panel.example.test',
    direct = false,
  } = {}) {
    const req = {
      url: mount,
      method,
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host,
        origin,
        'x-fixture-admitted': admitted ? 'yes' : 'no',
        ...(session ? { cookie } : {}),
      },
    };
    const headers = new Map();
    const res = {
      statusCode: 0,
      headersSent: false,
      writableEnded: false,
      body: undefined,
      getHeader(name) {
        return headers.get(name.toLowerCase());
      },
      setHeader(name, value) {
        headers.set(name.toLowerCase(), value);
      },
      writeHead(status, values = {}) {
        this.statusCode = status;
        for (const [name, value] of Object.entries(values)) this.setHeader(name, value);
        this.headersSent = true;
        return this;
      },
      end(value) {
        this.body = value;
        this.headersSent = true;
        this.writableEnded = true;
        return this;
      },
    };
    if (direct) await nativeMount(req, res);
    else await boundary(req, res, () => nativeMount(req, res));
    assert.equal(res.writableEnded, true);
    return { status: res.statusCode, headers, body: res.body };
  }

  assert.equal((await send({ admitted: false })).status, 403);
  assert.equal((await send({ session: false })).status, 401);
  assert.equal((await send({ host: 'localhost:8787' })).status, 403);
  const rejected = await send({ direct: true });
  assert.ok(
    rejected.status >= 400 && rejected.status < 500,
    'a request outside the verified owner boundary must be refused: ' + rejected.status,
  );
  assert.equal(probes, 0);

  const result = await send();
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.match(result.headers.get('content-type'), /^application\/json\b/);
  const snapshot = JSON.parse(result.body);
  assert.deepEqual(Object.keys(snapshot).sort(), [
    'mode',
    'observedAt',
    'platform',
    'runtime',
    'services',
    'version',
  ]);
  assert.equal(snapshot.observedAt, observedAt);
  assert.equal(snapshot.mode, 'read-only');
  assert.deepEqual(snapshot.runtime.storage, storage);
  assert.deepEqual(
    snapshot.services,
    services.map(({ name, state }) => ({
      id: name,
      label: name,
      ownership: 'external',
      state,
    })),
  );
  for (const method of ['HEAD', 'POST']) {
    assert.ok([403, 404, 405].includes((await send({ method })).status), method);
  }
  assert.equal(probes, 1);
});
