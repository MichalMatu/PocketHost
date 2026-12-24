import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRemotePanelPilotPlugin } from '../../apps/admin/plugins/remote-panel-pilot.ts';

import { readTermuxAdmin } from '../../apps/admin/plugins/termux-admin-read.ts';
import {
  createPanelAuthBoundary,
  createRemotePanelAuthBoundary,
  hasPanelOwnerSession,
  hasRemotePanelOwnerSession,
} from '../../src/modules/host/panel-auth-http.ts';

const auth = { fixture: true };
const wait = () => new Promise((resolve) => setImmediate(resolve));
const policy = {
  origin: 'https://panel.example.test',
  issuer: 'https://fixture.cloudflareaccess.com',
  audience: 'a'.repeat(64),
  accounts: ['owner@example.test'],
  builtAdminDirectory: '/synthetic',
};

test('verified remote entry starts with the native stack and preserves the admission boundary', async () => {
  const events = new EventEmitter();
  const token = 'a'.repeat(64);
  const owner = {
    state: () => 'configured',
    authenticate: (value, _touch, mode) =>
      value === token && mode === 'remote' ? { username: 'fixture' } : null,
  };
  let reads = 0,
    calls = 0,
    closes = 0;
  let dispatch;
  const entry = createRemotePanelPilotPlugin(true, {
    readVerifiedPolicy: async () => {
      reads++;
      return policy;
    },
    start: async (actualAuth, options) => {
      assert.equal(actualAuth, owner);
      dispatch = options.handleScopedSites;
      return {
        origin: 'http://127.0.0.1:18881',
        async close() {
          closes++;
        },
      };
    },
  });
  const server = {
    httpServer: events,
    middlewares(request, response) {
      calls++;
      assert.equal(request.url, '/api/v1/host/snapshot?mode=current');
      assert.equal(hasPanelOwnerSession(request), true);
      assert.equal(hasRemotePanelOwnerSession(request), true);
      assert.equal(request.headers.host, '127.0.0.1:8787');
      assert.equal(request.headers.origin, 'http://127.0.0.1:8787');
      assert.equal(request.headers['x-pockethost-lan-proxy'], '1');
      assert.equal(request.headers['cf-access-jwt-assertion'], undefined);
      assert.equal(request.headers['x-pockethost-local-admin-proxy'], undefined);
      response.writeHead(200).end();
    },
  };
  server.middlewares.stack = [{ route: '/api/v1/host/snapshot' }];
  entry.observe(server, 8787);
  events.emit('listening');
  await wait();
  assert.equal(reads, 0);
  entry.bindPanelAuth(owner);
  await wait();
  assert.equal(reads, 1);
  assert.equal(typeof dispatch, 'function');
  const boundary = createRemotePanelAuthBoundary(owner, {
    origin: policy.origin,
    verifiedIngress: (request) => request.headers['cf-access-jwt-assertion'] === 'fixture-admitted',
  });
  async function send({
    url = '/api/v1/host/snapshot?mode=current',
    admitted = true,
    cookie = 'pockethost_panel_session=' + token,
    origin = policy.origin,
    direct = false,
  } = {}) {
    const incoming = {
      url,
      method: 'GET',
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: 'panel.example.test',
        origin,
        cookie,
        'cf-access-jwt-assertion': admitted ? 'fixture-admitted' : 'fixture-denied',
        'x-pockethost-local-admin-proxy': 'client-value',
      },
    };
    const response = {
      statusCode: 0,
      setHeader() {},
      writeHead(status) {
        this.statusCode = status;
        return this;
      },
      end() {},
    };
    if (direct) await dispatch(incoming, response);
    else await boundary(incoming, response, () => dispatch(incoming, response));
    return response.statusCode;
  }
  assert.equal(await send({ direct: true }), 403);
  assert.equal(await send({ admitted: false }), 403);
  assert.equal(await send({ origin: 'https://other.example.test' }), 403);
  assert.equal(await send({ cookie: '' }), 401);
  assert.equal(await send({ url: '/api/v1/panel-auth/login-required' }), 404);
  assert.equal(await send({ url: '/api/v1/shizuku/remote-shell/run' }), 404);
  assert.equal(await send({ url: '/api/v1/shizuku/action/run' }), 404);
  assert.equal(await send({ url: '/api/v1/not-a-registered-api' }), 404);
  assert.equal(await send({ url: '/terminal/' }), 404);
  assert.equal(await send({ url: '/@vite/client' }), 404);
  assert.equal(calls, 0);
  assert.equal(await send(), 200);
  assert.equal(calls, 1);
  events.emit('close');
  await wait();
  assert.equal(closes, 1);
});

test('disabled and unverified pilot never call the listener', async () => {
  let reads = 0;
  const deps = {
    readVerifiedPolicy: async () => {
      reads++;
      return null;
    },
    start: async () => assert.fail('inactive pilot must never start'),
  };
  const events = new EventEmitter();
  const disabled = createRemotePanelPilotPlugin(false, deps);
  assert.equal(disabled.isEnabled(), false);
  disabled.observe({ httpServer: events, middlewares() {} }, 8787);
  disabled.bindPanelAuth(auth);
  events.emit('listening');
  assert.equal(reads, 0);
  const unknown = createRemotePanelPilotPlugin(true, deps);
  unknown.observe({ httpServer: events, middlewares() {} }, 8787);
  unknown.bindPanelAuth(auth);
  events.emit('listening');
  await wait();
  assert.equal(reads, 1);
  events.emit('close');
});

test('owned opt-in is absent by default and rejects wrong content, permissive files and symlinks', async (t) => {
  const { mkdir, mkdtemp, writeFile, chmod, unlink, symlink, realpath, rm } =
    await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { isManagedPilotWorkspace, readOwnedRemotePilotOptIn } =
    await import('../../apps/admin/plugins/remote-panel-pilot.ts');
  const tmp = await realpath(await mkdtemp(join(tmpdir(), 'pockethost-pilot-optin-')));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const main = join(tmp, 'private');
  await mkdir(main, { mode: 0o700 });
  const marker = join(main, 'remote-panel-opt-in-v1');
  assert.equal(readOwnedRemotePilotOptIn(main), false);
  await writeFile(marker, 'wrong\n', { mode: 0o600 });
  assert.equal(readOwnedRemotePilotOptIn(main), false);
  await writeFile(marker, 'pockethost-owner-pilot-v1\n', { mode: 0o600 });
  assert.equal(readOwnedRemotePilotOptIn(main), true);
  const pilot = createRemotePanelPilotPlugin(readOwnedRemotePilotOptIn(main));
  assert.equal(pilot.isEnabled(), true);
  assert.equal(isManagedPilotWorkspace(main), false);
  await chmod(marker, 0o644);
  assert.equal(readOwnedRemotePilotOptIn(main), false);
  await unlink(marker);
  const target = join(tmp, 'marker');
  await writeFile(target, 'pockethost-owner-pilot-v1\n', { mode: 0o600 });
  await symlink(target, marker);
  assert.equal(readOwnedRemotePilotOptIn(main), false);
});

test('Hosting access uses the native handler on LAN and the verified remote owner entry', async (t) => {
  const keys = {
    HOME: '/synthetic-pockethost-fixture',
    POCKETHOST_NODE_ACCESS_MODE: 'protected',
    POCKETHOST_NODE_OWNER_TOKEN: 'synthetic-owner-secret'.repeat(2),
    POCKETHOST_ENABLE_OWNED_SITE_DEV: '1',
    POCKETHOST_ENABLE_NODE_HOSTING_DEV: '1',
    POCKETHOST_PYTHON_CONTAINER: 'synthetic-python',
  };
  const saved = new Map(Object.keys(keys).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, keys);
  const localToken = 'b'.repeat(64);
  const remoteToken = 'a'.repeat(64);
  const owner = {
    state: () => 'configured',
    developmentBinding: () => null,
    authenticate: (value, _touch, mode) =>
      value === (mode === 'remote' ? remoteToken : localToken) ? { username: 'fixture' } : null,
  };
  const wired = createRemotePanelAuthBoundary(owner, {
    origin: policy.origin,
    verifiedIngress: (request) => request.headers['cf-access-jwt-assertion'] === 'fixture-admitted',
  });
  const lan = createPanelAuthBoundary(owner, 8787);
  const prefix = '/api/v1/termux-admin';
  const query = '/?mode=hosting-security';
  let calls = 0;
  async function send({
    remote = false,
    token = remote ? remoteToken : localToken,
    admitted = true,
    url = query,
    method = 'GET',
  } = {}) {
    const host = remote ? 'panel.example.test' : '127.0.0.1:8787';
    const request = {
      url: prefix + url,
      method,
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host,
        ...(remote
          ? {
              'cf-access-jwt-assertion': admitted ? 'fixture-admitted' : 'fixture-denied',
            }
          : { 'x-pockethost-lan-proxy': '1' }),
        ...(token ? { cookie: 'pockethost_panel_session=' + token } : {}),
      },
    };
    const response = {
      statusCode: 200,
      body: undefined,
      setHeader() {},
      end(body) {
        this.body = JSON.parse(body);
      },
    };
    let work;
    const native = () => {
      assert.equal(hasPanelOwnerSession(request), true);
      assert.equal(hasRemotePanelOwnerSession(request), remote);
      request.url = url;
      calls++;
      work = readTermuxAdmin(request, response, {});
    };
    if (remote) await wired(request, response, native);
    else await lan.middleware(request, response, native);
    await work;
    return response;
  }
  assert.equal((await send({ token: '' })).statusCode, 401);
  assert.equal((await send({ remote: true, admitted: false })).statusCode, 403);
  assert.equal((await send({ remote: true, token: localToken })).statusCode, 401);
  assert.equal(calls, 0);
  const local = await send();
  const remote = await send({ remote: true });
  assert.equal(local.statusCode, 200);
  assert.equal(remote.statusCode, 200);
  assert.deepEqual(remote.body, local.body);
  assert.deepEqual(remote.body, {
    mode: 'protected',
    selectedMode: 'protected',
    policyValid: true,
    configured: true,
    authorized: true,
    nodeEnabled: true,
    pythonEnabled: true,
    localControl: false,
    restartRequired: false,
  });
  assert.equal((await send({ remote: true })).body.authorized, true);
  assert.equal((await send({ remote: true, url: '/?mode=terminal-status' })).statusCode, 403);
});
