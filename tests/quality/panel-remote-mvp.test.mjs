import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, request } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';
import { createRemotePanelAuthBoundary, hasPanelOwnerSession } from '../../src/modules/host/panel-auth-http.ts';

const origin = 'https://panel.example.test';
const api = '/api/v1/panel-auth';
const start = '/api/v1/sites/site-' + 'a'.repeat(32) + '/start';
const password = 'synthetic-remote-fixture-only';

test('remote sign-in is independent of the LAN switch and grants one scoped site action', async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-remote-test-'));
  const auth = new PanelAuth(join(temp, 'account'));
  await auth.initializeLocal('owner', password);
  let actions = 0;
  let admitted = true;
  const boundary = createRemotePanelAuthBoundary(auth, {
    origin,
    verifiedIngress: () => admitted,
  });
  const server = createServer((request, response) => {
    void boundary(request, response, () => {
      assert.equal(hasPanelOwnerSession(request), true);
      if (request.url === start) actions++;
      response.end(JSON.stringify({ actions }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(temp, { recursive: true, force: true });
  });
  const invoke = (path, method, data, cookie) =>
    new Promise((resolve, reject) => {
      const body = data === undefined ? undefined : JSON.stringify(data);
      const req = request({
        hostname: '127.0.0.1',
        port: server.address().port,
        method,
        path,
        headers: {
          Host: 'panel.example.test',
          ...(body === undefined ? {} : {
            Origin: origin,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            'X-PocketHost-Intent': 'panel-auth',
          }),
          ...(cookie ? { Cookie: cookie } : {}),
        },
      }, (res) => {
        let response = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { response += chunk; });
        res.on('end', () => resolve({
          status: res.statusCode,
          json: () => JSON.parse(response),
          headers: { get: (name) => {
            const value = res.headers[name];
            return Array.isArray(value) ? value[0] : value;
          } },
        }));
      });
      req.on('error', reject);
      req.end(body);
    });
  const get = (path, cookie) => invoke(path, 'GET', undefined, cookie);
  const post = (path, body, cookie) => invoke(path, 'POST', body, cookie);
  assert.throws(() => createRemotePanelAuthBoundary(auth, { origin: 'http://panel.example.test', verifiedIngress: () => true }));
  assert.equal((await get('/api/v1/sites')).status, 401);
  assert.equal((await post(start, {})).status, 401);
  assert.equal(actions, 0);
  admitted = false;
  assert.equal((await post(api + '/login', { username: 'owner', password })).status, 403);
  admitted = { verified: true };
  assert.equal((await post(api + '/login', { username: 'owner', password })).status, 403);
  admitted = true;
  const lan = await auth.login('owner', password);
  assert.equal(lan.ok, true);
  assert.equal((await get('/api/v1/sites', 'pockethost_panel_session=' + lan.token)).status, 401);
  assert.equal(auth.setLoginRequiredLocal(false), true);
  assert.equal((await get('/api/v1/sites')).status, 401);
  assert.equal((await post(start, {})).status, 401);
  assert.equal((await (await get(api + '/status')).json()).loginRequired, true);
  const remote = await post(api + '/login', { username: 'owner', password });
  assert.equal(remote.status, 200);
  assert.equal(remote.headers.get('cache-control'), 'no-store');
  const set = remote.headers.get('set-cookie');
  assert.match(set, /Path=\/api\/v1; HttpOnly; SameSite=Strict; Max-Age=28800; Secure$/);
  assert.doesNotMatch(set, /Domain=|Path=\/terminal/);
  const cookie = set.split(';')[0];
  assert.equal(auth.authenticate(cookie.slice(cookie.indexOf('=') + 1)), null);
  assert.equal((await (await get(api + '/status', cookie)).json()).authenticated, true);
  assert.equal((await get('/api/v1/sites', cookie)).headers.get('cache-control'), 'no-store');
  assert.equal((await post(start, {}, cookie)).status, 200);
  assert.equal(actions, 1);
  assert.equal((await post(api + '/login-required', { required: false }, cookie)).status, 404);
  assert.equal((await get('/terminal/', cookie)).status, 404);
  assert.equal((await post(api + '/logout', {}, cookie)).status, 200);
  assert.equal((await post(start, {}, cookie)).status, 401);
  assert.equal(actions, 1);
  const again = await post(api + '/login', { username: 'owner', password });
  assert.equal(again.status, 200);
  const renewed = again.headers.get('set-cookie').split(';')[0];
  assert.equal(auth.setLoginRequiredLocal(true), true);
  assert.equal((await get('/api/v1/sites', renewed)).status, 401);
});
