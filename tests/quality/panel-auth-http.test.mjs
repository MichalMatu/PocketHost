import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';
import { hostingOwnerAccess } from '../../src/modules/host/hosting-security.ts';
import {
  createPanelAuthBoundary,
  hasPanelOwnerSession,
  PANEL_SHARED_BROWSER_FILES,
} from '../../src/modules/host/panel-auth-http.ts';
import {
  PANEL_SESSION_COOKIE,
  panelSessionCookies,
  readPanelSessionCookie,
  withoutPanelSessionCookie,
  withoutPanelSetCookie,
} from '../../src/modules/host/panel-auth-cookies.ts';

const FIRST = 'synthetic-http-fixture-first';
const NEXT = 'synthetic-http-fixture-next';

test('all relative shared browser imports have an explicitly reviewed allowlist entry', () => {
  const uiRoot = fileURLToPath(new URL('../../apps/admin/src/', import.meta.url));
  const names = new Set();
  for (const relative of readdirSync(uiRoot, { recursive: true })) {
    if (!/\.(?:tsx?|jsx?)$/.test(relative)) continue;
    const source = readFileSync(join(uiRoot, relative), 'utf8');
    for (const match of source.matchAll(
      /(?:from\s*|import\s*\(\s*)["'](?:\.\.\/)+src\/shared\/([a-z0-9-]+)(?:\.ts)?["']/g,
    ))
      names.add(match[1] + '.ts');
  }
  assert.deepEqual(
    [...names].sort(),
    PANEL_SHARED_BROWSER_FILES.map((file) => basename(file)).sort(),
  );
});

test('reserved session cookies are scoped, duplicate credentials rejected, hosted forwarding preserves unrelated cookies', () => {
  const token = 'a'.repeat(64);
  const cookies = panelSessionCookies(token);
  assert.equal(cookies.length, 2);
  assert.match(cookies[0], /Path=\/api\/v1; HttpOnly; SameSite=Strict/);
  assert.match(cookies[1], /Path=\/terminal\/; HttpOnly; SameSite=Strict/);
  assert.equal(readPanelSessionCookie(PANEL_SESSION_COOKIE + '=' + token), token);
  assert.equal(
    readPanelSessionCookie(
      PANEL_SESSION_COOKIE + '=' + token + '; ' + PANEL_SESSION_COOKIE + '=' + token,
    ),
    null,
  );
  assert.equal(
    withoutPanelSessionCookie('app=ok; ' + PANEL_SESSION_COOKIE + '=' + token),
    'app=ok',
  );
  assert.deepEqual(withoutPanelSetCookie(['app=ok; Path=/', cookies[0]]), ['app=ok; Path=/']);
  assert.ok(panelSessionCookies(null).every((cookie) => cookie.includes('Max-Age=0')));
  assert.ok(panelSessionCookies(token, true).every((cookie) => cookie.endsWith('; Secure')));
});

test('actual HTTP boundary permits only on-device setup, refuses anonymous and spoofed requests before and after setup, guards cookie login and mutations', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pockethost-panel-http-'));
  const auth = new PanelAuth(join(root, 'account'));
  let boundary;
  const server = createServer((request, response) => {
    void boundary.middleware(request, response, () => {
      if (request.url === '/api/v1/hosting-session-fixture') {
        const token = request.headers['x-pockethost-node-owner'];
        response.end(
          JSON.stringify({
            protected: hostingOwnerAccess('protected', '').authorized(token, request),
            invalid: hostingOwnerAccess('invalid', '').authorized(token, request),
          }),
        );
        return;
      }
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ owner: hasPanelOwnerSession(request) }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { force: true, recursive: true });
  });
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  boundary = createPanelAuthBoundary(auth, port, () => true);
  const api = '/api/v1/panel-auth';
  const get = (path, headers = {}) =>
    fetch(origin + path, { headers: { 'X-PocketHost-Lan-Proxy': '1', ...headers } });
  const post = (path, data, headers = {}) =>
    fetch(origin + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-PocketHost-Intent': 'panel-auth',
        'X-PocketHost-Lan-Proxy': '1',
        ...headers,
      },
      body: JSON.stringify(data),
    });
  for (const path of [
    '/api/v1/sites',
    '/api/v1/hosting-session-fixture',
    '/terminal/',
    '/@fs/private',
  ]) {
    assert.equal((await get(path)).status, 401);
  }
  assert.equal((await get('/dashboard')).status, 200);
  assert.equal((await post(api + '/activate', { username: 'owner', password: FIRST })).status, 409);
  assert.equal((await post(api + '/setup', { username: 'owner', password: FIRST })).status, 403);
  assert.equal(auth.state(), 'unconfigured');
  const setup = await fetch(origin + api + '/setup', {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      'X-PocketHost-Intent': 'panel-auth',
      'X-PocketHost-Local-Admin-Proxy': '1',
    },
    body: JSON.stringify({ username: 'owner', password: FIRST }),
  });
  assert.equal(setup.status, 200);
  assert.equal(auth.state(), 'configured');
  // A direct loopback caller cannot turn the historical intent header into
  // a session. The independent GitHub executor does not use this API.
  assert.equal(
    (
      await fetch(origin + '/api/v1/termux-admin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-PocketHost-Agent-Intent': 'termux-owner-agent',
          'X-PocketHost-Intent': 'termux-admin',
        },
        body: JSON.stringify({ action: 'package-preview' }),
      })
    ).status,
    401,
  );
  for (const path of [
    '/api/v1/sites',
    '/api/v1/termux-admin?mode=files',
    '/terminal/',
    '/@fs/private',
  ]) {
    assert.equal((await get(path)).status, 401);
  }
  assert.equal((await get('/dashboard')).status, 200);
  // Exact UI shell paths have the same read-only admission as Dashboard.
  for (const path of [
    '/termux/diagnostics',
    '/termux/diagnostics/processes',
    '/archives',
    '/project-backups',
    '/backups',
    '/security/network',
  ]) {
    assert.deepEqual(await (await get(path)).json(), { owner: false });
    assert.equal((await fetch(origin + path, { method: 'HEAD' })).status, 200);
    assert.equal((await post(path, {})).status, 401);
    const redirect = await fetch(origin + path, {
      headers: { Accept: 'text/html' },
      redirect: 'manual',
    });
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('location'), 'http://127.0.0.2:' + port + path);
  }
  assert.equal((await get('/termux/diagnostics/unreviewed')).status, 401);
  assert.equal((await get('/termux/diagnostics/processes/extra')).status, 401);
  for (const path of ['/settings/network', '/settings/appearance', '/security/network/extra']) {
    assert.equal((await get(path)).status, 401);
  }
  assert.equal((await get('/archives/extra')).status, 401);
  assert.equal((await get('/project-backups/extra')).status, 401);
  assert.equal((await get('/node_modules/vite/dist/client/env.mjs')).status, 200);
  assert.equal((await get('/node_modules/vite/dist/client/client.mjs')).status, 401);
  assert.equal((await get('/node_modules/vite/package.json')).status, 401);
  for (const asset of [
    '/node_modules/.vite/deps/@base-ui_react_toast.js?v=fixture',
    '/node_modules/.vite/deps/@tanstack_react-table.js',
    '/node_modules/.vite/deps/chunk-ABC123.js',
  ]) {
    assert.equal((await get(asset)).status, 200);
    assert.equal((await post(asset, {})).status, 401);
  }
  for (const denied of [
    '/node_modules/@base-ui/react/package.json',
    '/node_modules/.vite/deps/@base-ui_react_toast.js.map',
    '/node_modules/.vite/deps/_metadata.json',
    '/node_modules/.vite/deps/@scope/nested.js',
  ]) {
    assert.equal((await get(denied)).status, 401);
  }
  const shared = '/@fs' + fileURLToPath(new URL('../../src/shared/', import.meta.url));
  for (const name of [
    'node-runtime-config.ts',
    'node-dependency-plan.ts',
    'node-sqlite-studio.ts',
    'python-runtime-selection.ts',
    'python-source-plan.ts',
    'python-data-selection.ts',
    'node-source-capacity.ts',
    'hosting-capacity.ts',
    'static-site-assets.ts',
  ]) {
    assert.equal((await get(shared + name)).status, 200);
    assert.equal((await get(shared + name + '?import')).status, 200);
    assert.equal((await fetch(origin + shared + name, { method: 'HEAD' })).status, 200);
    assert.equal((await post(shared + name, {})).status, 401);
  }
  assert.equal((await get(shared + 'not-reviewed.ts')).status, 401);
  const privateFile = '/@fs' + fileURLToPath(new URL('../../package.json', import.meta.url));
  assert.equal((await get(privateFile)).status, 401);
  const redirect = await fetch(origin + '/dashboard?tab=overview', {
    headers: { Accept: 'text/html' },
    redirect: 'manual',
  });
  assert.equal(redirect.status, 302);
  assert.equal(
    redirect.headers.get('location'),
    'http://127.0.0.2:' + port + '/dashboard?tab=overview',
  );
  assert.equal((await get(api + '/status')).status, 200);
  assert.equal(
    (
      await post(
        '/api/v1/termux-admin',
        {},
        {
          'X-PocketHost-Agent-Intent': 'termux-owner-agent',
          'X-PocketHost-Intent': 'termux-admin',
        },
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await post(
        api + '/login',
        { username: 'owner', password: FIRST },
        { Origin: 'http://example.test' },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await post(
        api + '/login',
        { username: 'owner', password: FIRST },
        { 'X-PocketHost-Lan-Proxy': '0' },
      )
    ).status,
    403,
  );
  assert.equal((await post(api + '/login', { username: 'owner', password: NEXT })).status, 401);
  const login = await post(api + '/login', { username: 'owner', password: FIRST });
  assert.equal(login.status, 200);
  const loginBody = await login.json();
  assert.deepEqual(loginBody, {
    state: 'configured',
    authenticated: true,
    localControl: false,
    username: 'owner',
  });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const headers = { Cookie: cookie };
  assert.equal((await fetch(origin + '/api/v1/sites', { headers })).status, 401);
  assert.deepEqual(await (await get('/api/v1/sites', headers)).json(), { owner: true });
  assert.equal(
    (
      await fetch(origin + '/api/v1/sites', {
        headers: {
          ...headers,
          'X-PocketHost-Local-Admin-Proxy': '1',
        },
      })
    ).status,
    401,
  );
  assert.deepEqual(await (await get('/api/v1/hosting-session-fixture', headers)).json(), {
    protected: true,
    invalid: false,
  });
  assert.deepEqual(await (await get('/terminal/', headers)).json(), { owner: true });
  assert.equal(
    (await post('/api/v1/sites', {}, { ...headers, Origin: 'http://example.test' })).status,
    401,
  );
  assert.equal((await post('/api/v1/sites', {}, headers)).status, 200);
  assert.equal(
    (await post(api + '/password', { currentPassword: NEXT, newPassword: FIRST }, headers)).status,
    401,
  );
  assert.equal(
    (await post(api + '/password', { currentPassword: FIRST, newPassword: NEXT }, headers)).status,
    200,
  );
  assert.equal((await get('/api/v1/sites', headers)).status, 401);
  assert.equal((await post(api + '/login', { username: 'owner', password: FIRST })).status, 401);
  const next = await post(api + '/login', { username: 'owner', password: NEXT });
  assert.equal(next.status, 200);
  const newCookie = next.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await post(api + '/logout', {}, { Cookie: newCookie })).status, 200);
  assert.equal((await get('/api/v1/sites', { Cookie: newCookie })).status, 401);
});

test('on-device optional login preserves account; LAN and mixed markers always require valid sessions', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pockethost-login-mode-'));
  const directory = join(root, 'account');
  const auth = new PanelAuth(directory);
  await auth.initializeLocal('owner', FIRST);
  let boundary;
  const server = createServer((request, response) => {
    void boundary.middleware(request, response, () => {
      response.end(JSON.stringify({ owner: hasPanelOwnerSession(request) }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { force: true, recursive: true });
  });
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  boundary = createPanelAuthBoundary(auth, port);
  const api = '/api/v1/panel-auth';
  const get = (path, headers = {}) =>
    fetch(origin + path, { headers: { 'X-PocketHost-Lan-Proxy': '1', ...headers } });
  const post = (path, data, headers = {}) =>
    fetch(origin + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-PocketHost-Intent': 'panel-auth',
        'X-PocketHost-Lan-Proxy': '1',
        ...headers,
      },
      body: JSON.stringify(data),
    });
  const localGet = (path, headers = {}) =>
    fetch(origin + path, { headers: { 'X-PocketHost-Local-Admin-Proxy': '1', ...headers } });
  const localPost = (path, data, headers = {}) =>
    fetch(origin + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-PocketHost-Intent': 'panel-auth',
        'X-PocketHost-Local-Admin-Proxy': '1',
        ...headers,
      },
      body: JSON.stringify(data),
    });
  assert.equal((await post(api + '/login-required', { required: false })).status, 403);
  const lanLogin = await post(api + '/login', { username: 'owner', password: FIRST });
  assert.equal(lanLogin.status, 200);
  const lanCookie = lanLogin.headers.getSetCookie()[0].split(';')[0];
  assert.equal(
    (await post(api + '/login-required', { required: false }, { Cookie: lanCookie })).status,
    403,
  );
  const login = await localPost(api + '/login', { username: 'owner', password: FIRST });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const headers = { Cookie: cookie };
  assert.equal(
    (
      await localPost(
        api + '/login-required',
        { required: false },
        {
          ...headers,
          Origin: 'http://evil.test',
        },
      )
    ).status,
    403,
  );
  assert.equal(
    (await localPost(api + '/login-required', { required: false }, headers)).status,
    200,
  );
  assert.ok(new PanelAuth(directory).developmentBinding());
  assert.deepEqual(await (await localGet(api + '/status')).json(), {
    state: 'configured',
    authenticated: false,
    localControl: true,
    loginRequired: false,
    accessAllowed: true,
  });
  assert.deepEqual(await (await get(api + '/status')).json(), {
    state: 'configured',
    authenticated: false,
    localControl: false,
  });
  assert.deepEqual(await (await localGet('/api/v1/sites')).json(), { owner: true });
  assert.equal((await localPost('/api/v1/sites', {})).status, 200);
  assert.equal((await get('/api/v1/sites')).status, 401);
  assert.equal((await post('/api/v1/sites', {})).status, 401);
  assert.equal((await get('/terminal/')).status, 401);
  assert.equal((await localGet('/api/v1/sites', { 'X-PocketHost-Lan-Proxy': '1' })).status, 401);
  assert.equal((await fetch(origin + '/api/v1/sites')).status, 401);
  assert.equal((await localPost('/api/v1/sites', {}, { Origin: 'http://evil.test' })).status, 401);
  assert.equal(
    (await localPost(api + '/password', { currentPassword: FIRST, newPassword: NEXT })).status,
    401,
  );
  assert.equal((await post(api + '/login-required', { required: true })).status, 403);
  const duringDevelopment = await post(api + '/login', { username: 'owner', password: FIRST });
  assert.equal(duringDevelopment.status, 200);
  const developmentCookie = duringDevelopment.headers.getSetCookie()[0].split(';')[0];
  assert.deepEqual(await (await get('/api/v1/sites', { Cookie: developmentCookie })).json(), {
    owner: true,
  });
  assert.equal((await localPost(api + '/login-required', { required: true })).status, 200);
  assert.equal(new PanelAuth(directory).developmentBinding(), null);
  assert.equal((await get('/api/v1/sites', { Cookie: developmentCookie })).status, 401);
  assert.equal((await localGet('/api/v1/sites', headers)).status, 401);
  assert.equal((await get('/api/v1/sites')).status, 401);
  assert.equal((await post(api + '/login', { username: 'owner', password: FIRST })).status, 200);
});
