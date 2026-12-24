import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The runtime captures its private named-publication store at module load.
// Keep the entire fixture process away from the real device's account state.
const fixtureRoot = mkdtempSync(path.join(os.tmpdir(), 'termux-admin-api-'));
const previousHome = process.env.HOME;
process.env.HOME = path.join(fixtureRoot, 'home');
mkdirSync(process.env.HOME, { mode: 0o700 });
after(() => {
  if (previousHome === undefined) delete process.env.HOME;
  else process.env.HOME = previousHome;
  rmSync(fixtureRoot, { recursive: true, force: true });
});
const { termuxAdminApi } = await import('../../apps/admin/plugins/termux-admin-api.ts');
const { TermuxFileRoots } = await import('../../src/modules/host/termux-file-roots.ts');
const { createPanelAuthBoundary } = await import('../../src/modules/host/panel-auth-http.ts');

function fixture(context, auth) {
  let handler;
  const plugin = termuxAdminApi(context);
  assert.equal(plugin.apply, 'serve');
  plugin.configureServer({
    middlewares: {
      use(route, callback) {
        assert.equal(route, '/api/v1/termux-admin');
        handler = callback;
      },
    },
  });
  assert.equal(typeof handler, 'function');
  return async (changes = {}, body = '') => {
    let data;
    let ended = 0;
    const headers = new Map();
    const request = {
      method: 'GET',
      url: '/',
      headers: { host: '127.0.0.1:8787' },
      socket: { remoteAddress: '127.0.0.1' },
      setTimeout() {},
      async *[Symbol.asyncIterator]() {
        yield Buffer.from(body);
      },
      ...changes,
    };
    const response = {
      statusCode: 200,
      setHeader(name, value) {
        headers.set(name.toLowerCase(), value);
      },
      end(value) {
        data = value;
        ended++;
      },
    };
    if (auth) {
      const original = request.url;
      request.url = '/api/v1/termux-admin' + original;
      let operation;
      await auth.middleware(request, response, () => {
        request.url = original;
        operation = handler(request, response);
      });
      await operation;
    } else await handler(request, response);
    assert.equal(ended, 1);
    assert.equal(headers.get('cache-control'), 'no-store');
    return { status: response.statusCode, headers, data };
  };
}

const intent = {
  host: '127.0.0.1:8787',
  origin: 'http://127.0.0.1:8787',
  'x-pockethost-intent': 'termux-admin',
  'content-type': 'application/json',
};
const post = { method: 'POST', headers: intent };
const payload = (name) => JSON.stringify({ action: 'terminal', name });

test('Termux API preserves exact raw log bytes and read-only routing', async () => {
  const bytes = Buffer.from([0, 255, 10, 13]);
  let reads = 0;
  const api = fixture({
    rawAgentLog: {
      read(cursor) {
        assert.equal(cursor, '1:2:3');
        reads++;
        return { state: 'ok', bytes, cursor: '1:2:7', reset: false, more: true };
      },
    },
  });
  const url = '/?mode=local-agent-raw-log&cursor=1:2:3';
  assert.equal((await api({ url, headers: { host: 'foreign.test' } })).status, 403);
  assert.equal((await api({ url: '/invalid' })).status, 404);
  assert.equal((await api({ url: '/?mode=local-agent-raw-log&cursor=bad' })).status, 400);
  assert.equal(reads, 0);
  const result = await api({ url });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, bytes);
  assert.equal(result.headers.get('content-type'), 'application/octet-stream');
  assert.equal(result.headers.get('x-agent-log-cursor'), '1:2:7');
  assert.equal(result.headers.get('x-agent-log-more'), '1');
  assert.equal(reads, 1);
});

test('Termux API serializes typed actions and recovers the queue after a refusal', async () => {
  const calls = [];
  let release;
  let entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const api = fixture({
    terminal: {
      async start() {
        calls.push('start');
        entered();
        await new Promise((resolve) => {
          release = resolve;
        });
        throw Error('fixture refusal');
      },
      stop() {
        calls.push('stop');
        return { state: 'stopped' };
      },
    },
  });
  assert.equal((await api({ method: 'POST' }, payload('start'))).status, 403);
  assert.equal((await api(post, '{"action":"terminal","extra":true}')).status, 409);
  assert.deepEqual(calls, []);
  const first = api(post, payload('start'));
  await started;
  const second = api(post, payload('stop'));
  await Promise.resolve();
  assert.deepEqual(calls, ['start']);
  release();
  assert.equal((await first).status, 409);
  const stopped = await second;
  assert.equal(stopped.status, 200);
  assert.deepEqual(JSON.parse(stopped.data), { terminal: { state: 'stopped' } });
  assert.deepEqual(calls, ['start', 'stop']);
});

test('Termux delete reports only known pre-mutation refusals', async () => {
  const folder = mkdtempSync(path.join(process.env.HOME, 'delete-refusals-'));
  const name = path.basename(folder);
  writeFileSync(path.join(folder, 'keep.txt'), 'unchanged');
  const files = new TermuxFileRoots({
    home: process.env.HOME,
    prefix: process.env.HOME,
    shared: process.env.HOME,
  });
  const api = fixture({ fileRoots: files });
  const remove = (relative) =>
    api(
      post,
      JSON.stringify({ action: 'full-file', root: 'home', name: 'delete', path: relative }),
    );
  for (const [relative, reason] of [
    [name + '/missing.txt', 'file-absent'],
    [name, 'directory-not-empty'],
  ]) {
    const reply = await remove(relative);
    assert.equal(reply.status, 409);
    assert.deepEqual(JSON.parse(reply.data), { error: 'operation-failed-or-refused', reason });
  }
  assert.equal(readFileSync(path.join(folder, 'keep.txt'), 'utf8'), 'unchanged');
  const unknown = fixture({
    fileRoots: {
      apply() {
        throw new Error('file-absent');
      },
    },
  });
  const reply = await unknown(
    post,
    JSON.stringify({ action: 'full-file', root: 'home', name: 'delete', path: name }),
  );
  assert.equal(reply.status, 409);
  assert.deepEqual(JSON.parse(reply.data), { error: 'operation-failed-or-refused' });
});

test('Termux file actions distinguish omitted content from an empty file', async () => {
  const calls = [];
  const api = fixture({
    files: {
      apply(...args) {
        calls.push(args);
      },
    },
    fileRoots: {
      apply(...args) {
        calls.push(args);
        return { changed: true };
      },
    },
  });
  assert.equal(
    (await api(post, JSON.stringify({ action: 'file', name: 'mkdir', path: 'folder' }))).status,
    200,
  );
  assert.equal(
    (
      await api(
        post,
        JSON.stringify({
          action: 'full-file',
          name: 'save',
          root: 'home',
          path: 'a.txt',
          content: '',
        }),
      )
    ).status,
    200,
  );
  assert.deepEqual(calls, [
    ['mkdir', 'folder', {}],
    ['home', 'save', 'a.txt', { content: '' }],
  ]);
});

test('Cloudflare account routes use the existing typed intent boundary and local readback', async () => {
  const calls = [];
  const status = { configured: false, account: null, zone: null };
  const api = fixture({
    cloudflare: {
      account: {
        status() {
          calls.push('status');
          return status;
        },
        test(token, accountId) {
          calls.push(['test', token, accountId]);
          return { accounts: [], account: null, zones: [], tunnels: [] };
        },
        remove() {
          calls.push('remove');
          return status;
        },
      },
    },
  });
  const url = '/?mode=cloudflare-account';
  assert.deepEqual(JSON.parse((await api({ url })).data), status);
  const input = {
    action: 'cloudflare-account',
    name: 'test',
    content: 'fixture-only',
    path: '',
  };
  assert.equal((await api({ method: 'POST' }, JSON.stringify(input))).status, 403);
  assert.equal((await api(post, JSON.stringify({ ...input, root: 'unexpected' }))).status, 409);
  const observed = await api(post, JSON.stringify(input));
  assert.equal(observed.status, 200);
  assert.equal(observed.data.includes('fixture-only'), false);
  assert.equal(
    (await api(post, JSON.stringify({ action: 'cloudflare-account', name: 'remove' }))).status,
    200,
  );
  assert.deepEqual(calls, ['status', ['test', 'fixture-only', ''], 'remove']);
});

test('MQTT lifecycle uses fixed action only, without service paths', async () => {
  const calls = [];
  const api = fixture({
    protectedServices: {
      mqttLifecycle: {
        apply(name) {
          calls.push(name);
          return { verified: true, state: 'running', autostart: false };
        },
      },
    },
  });
  const input = { action: 'mqtt-lifecycle', name: 'start' };
  assert.equal((await api({ method: 'POST' }, JSON.stringify(input))).status, 403);
  assert.equal((await api(post, JSON.stringify({ ...input, path: 'sshd' }))).status, 409);
  assert.deepEqual(calls, []);
  assert.equal((await api(post, JSON.stringify(input))).status, 200);
  assert.deepEqual(calls, ['start']);
});

test('Terminal and SSH read routes preserve owned but unavailable terminal status', async () => {
  const terminal = { running: true, url: null };
  const api = fixture({
    terminal: {
      async observeStatus() {
        return terminal;
      },
      session() {
        return 'fixture-profile';
      },
    },
    sshConnections: { list: () => [] },
  });
  assert.deepEqual(JSON.parse((await api({ url: '/?mode=terminal-status' })).data), {
    terminal,
  });
  assert.deepEqual(JSON.parse((await api({ url: '/?mode=ssh-connections' })).data), {
    connections: [],
    terminal,
    activeSession: 'fixture-profile',
  });
});

test('hosting security policy mutation rejects the LAN proxy and non-browser callers', async () => {
  const api = fixture({});
  const body = JSON.stringify({
    action: 'hosting-security-policy',
    path: 'protected',
    name: 'trusted-lan',
  });
  assert.equal(
    (await api({ method: 'POST', headers: { ...intent, 'x-pockethost-lan-proxy': '1' } }, body))
      .status,
    403,
  );
  const local = await api({ url: '/?mode=hosting-security' });
  assert.equal(local.status, 200);
  assert.equal(JSON.parse(local.data).localControl, true);
  const lan = await api({
    url: '/?mode=hosting-security',
    headers: { host: '127.0.0.1:8787', 'x-pockethost-lan-proxy': '1' },
  });
  assert.equal(lan.status, 200);
  assert.equal(JSON.parse(lan.data).localControl, false);
  // Fixture HOME is intentionally not the device state directory.
  assert.equal((await api(post, body)).status, 409);
});

test('SSH key lookup refuses unauthenticated requests before reading keys', async () => {
  let reads = 0;
  const api = fixture({
    sshServer: {
      observeActiveKey() {
        reads++;
        return {};
      },
    },
  });
  const fingerprint = encodeURIComponent('SHA256:' + 'A'.repeat(43));
  const result = await api({ url: '/?mode=ssh-key-check&fingerprint=' + fingerprint });
  assert.equal(result.status, 401);
  assert.deepEqual(JSON.parse(result.data), { error: 'owner-session-required' });
  assert.equal(reads, 0);
});

test('SSH server uses typed settings and explicit lifecycle intent', async () => {
  const calls = [];
  const snapshot = { state: 'not-configured' };
  const api = fixture({
    sshServer: {
      inspect() {
        return snapshot;
      },
      apply(name, input) {
        calls.push([name, input]);
        return snapshot;
      },
    },
  });
  assert.deepEqual(JSON.parse((await api({ url: '/?mode=ssh-server' })).data), snapshot);
  const settings = { address: '192.168.0.16', port: 8022 };
  const payload = JSON.stringify({
    action: 'ssh-server',
    name: 'save',
    content: JSON.stringify(settings),
  });
  assert.equal((await api({ method: 'POST' }, payload)).status, 403);
  assert.equal(
    (await api(post, JSON.stringify({ action: 'ssh-server', name: 'start', path: 'sshd' }))).status,
    409,
  );
  assert.deepEqual(calls, []);
  assert.equal((await api(post, payload)).status, 200);
  assert.equal(
    (await api(post, JSON.stringify({ action: 'ssh-server', name: 'start' }))).status,
    200,
  );
  assert.deepEqual(calls, [
    ['save', settings],
    ['start', undefined],
  ]);
});

test('SSH port preflight refusal returns only an actionable fixed reason', async () => {
  let message = 'SSH port already in use';
  const api = fixture({
    sshServer: {
      apply() {
        throw Error(message);
      },
    },
  });
  const body = JSON.stringify({ action: 'ssh-server', name: 'start' });
  let result = await api(post, body);
  assert.equal(result.status, 409);
  assert.deepEqual(JSON.parse(result.data), {
    error: 'operation-failed-or-refused',
    reason: 'port-in-use',
  });
  message = 'SSH port availability unverified';
  result = await api(post, body);
  assert.equal(JSON.parse(result.data).reason, 'port-unverified');
  message = 'SSH listener did not open';
  result = await api(post, JSON.stringify({ action: 'ssh-server', name: 'restart' }));
  assert.equal(result.status, 409);
  assert.deepEqual(JSON.parse(result.data), {
    error: 'operation-failed-or-refused',
    reason: 'listener-closed',
  });
  message = 'private diagnostic from server';
  result = await api(post, body);
  assert.equal(JSON.parse(result.data).reason, 'unconfirmed');
});

test('SSH key operations use bounded content only and do not accept paths', async () => {
  const calls = [];
  const api = fixture({
    sshServer: {
      apply(name, input) {
        calls.push([name, input]);
        return { state: 'stopped' };
      },
    },
  });
  for (const [name, content] of [
    ['key-add', 'ssh-ed25519 fixture'],
    ['key-remove', 'SHA256:fixture'],
    ['key-mode', 'managed'],
  ]) {
    const body = { action: 'ssh-server', name, content };
    assert.equal(
      (await api(post, JSON.stringify({ ...body, path: 'authorized_keys' }))).status,
      409,
    );
    assert.equal((await api(post, JSON.stringify(body))).status, 200);
  }
  assert.equal(
    (
      await api(
        post,
        JSON.stringify({ action: 'ssh-server', name: 'key-add', content: 'a'.repeat(501) }),
      )
    ).status,
    409,
  );
  assert.equal(calls.length, 3);
});

test('MQTT Explorer uses the typed same-origin action and exact session GET', async () => {
  const calls = [];
  const api = fixture({
    mqttExplorer: {
      apply(name, content) {
        calls.push(['apply', name, content]);
        return { version: 1 };
      },
      read(id) {
        calls.push(['read', id]);
        return { version: 1 };
      },
    },
  });
  const input = {
    action: 'mqtt-explorer',
    name: 'subscribe',
    content: JSON.stringify({ filter: '#', qos: 0 }),
  };
  assert.equal((await api({ method: 'POST' }, JSON.stringify(input))).status, 403);
  assert.equal((await api(post, JSON.stringify({ ...input, path: 'remote' }))).status, 409);
  assert.deepEqual(calls, []);
  assert.equal((await api(post, JSON.stringify(input))).status, 200);
  assert.deepEqual(calls, [['apply', 'subscribe', input.content]]);
});

test('owner SSH key lookup returns only the active list and presence for the requested fingerprint', async () => {
  const calls = [];
  const session = 'b'.repeat(64);
  const auth = createPanelAuthBoundary({
    state: () => 'configured',
    developmentBinding: () => false,
    authenticate: (token) => token === session,
  });
  const api = fixture(
    {
      sshServer: {
        observeActiveKey(fingerprint) {
          calls.push(fingerprint);
          return { version: 1, keyMode: 'shared', presence: 'present' };
        },
      },
    },
    auth,
  );
  const headers = {
    host: '127.0.0.1:8787',
    'x-pockethost-lan-proxy': '1',
    cookie: 'pockethost_panel_session=' + session,
  };
  const fingerprint = 'SHA256:' + 'A'.repeat(43);
  const url = '/?mode=ssh-key-check&fingerprint=' + encodeURIComponent(fingerprint);
  assert.equal((await api({ url: url + '&key=' + fingerprint, headers })).status, 409);
  assert.equal(calls.length, 0);
  const reply = await api({ url, headers });
  assert.equal(reply.status, 200);
  assert.deepEqual(JSON.parse(reply.data), { version: 1, keyMode: 'shared', presence: 'present' });
  assert.deepEqual(calls, [fingerprint]);
});
