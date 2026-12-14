import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { createPanelAuthPlugin } from '../../apps/admin/plugins/panel-auth-api.ts';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';

test('auth plugin registers the boundary, strips terminal credentials and closes revoked upgrades', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pockethost-plugin-auth-'));
  const directory = join(root, 'account');
  const account = new PanelAuth(directory);
  let middleware;
  let adapter;
  const server = createServer((request, response) => {
    middleware(request, response, () => {
      if (request.url === '/terminal/') {
        if (adapter.terminalBypass(request, response) === false) {
          response.writeHead(403).end();
          return;
        }
        response.end(request.headers.cookie ?? '');
        return;
      }
      response.end('management');
    });
  });
  const sockets = new Set();
  server.on('upgrade', (request, socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    if (adapter.terminalBypass(request) === false) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { force: true, recursive: true });
  });
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  adapter = createPanelAuthPlugin(() => directory, port);
  adapter.plugin.configureServer({
    middlewares: {
      use: (fn) => {
        middleware = fn;
      },
    },
  });
  assert.equal(adapter.plugin.enforce, 'pre');
  assert.equal((await fetch(origin + '/api/v1/sites')).status, 200);
  await account.initializeLocal('owner', 'synthetic-plugin-password');
  assert.equal((await fetch(origin + '/api/v1/sites')).status, 401);
  const post = (action, data, cookie) =>
    fetch(origin + '/api/v1/panel-auth/' + action, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-PocketHost-Intent': 'panel-auth',
        'X-PocketHost-Lan-Proxy': '1',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(data),
    });
  const login = await post('login', { username: 'owner', password: 'synthetic-plugin-password' });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const terminal = await fetch(origin + '/terminal/', {
    headers: { Cookie: cookie + '; app=ok', 'X-PocketHost-Lan-Proxy': '1' },
  });
  assert.equal(await terminal.text(), 'app=ok');

  async function upgrade(credential) {
    const client = connect(port, '127.0.0.1');
    t.after(() => client.destroy());
    client.setTimeout(5000, () => client.destroy());
    await once(client, 'connect');
    const data = once(client, 'data');
    client.write(
      'GET /terminal/ws HTTP/1.1\r\nHost: 127.0.0.1:' +
        port +
        '\r\nOrigin: ' +
        origin +
        '\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nX-PocketHost-Lan-Proxy: 1\r\n' +
        (credential ? 'Cookie: ' + credential + '\r\n' : '') +
        '\r\n',
    );
    const [reply] = await data;
    return { client, reply: reply.toString('utf8') };
  }
  const rejected = await upgrade();
  assert.match(rejected.reply, /^HTTP\/1.1 403/);
  rejected.client.destroy();
  const admitted = await upgrade(cookie);
  assert.match(admitted.reply, /^HTTP\/1.1 101/);
  const closed = once(admitted.client, 'close');
  assert.equal((await post('logout', {}, cookie)).status, 200);
  await closed;
  assert.equal((await fetch(origin + '/terminal/', { headers: { Cookie: cookie } })).status, 401);
  const secondLogin = await post('login', {
    username: 'owner',
    password: 'synthetic-plugin-password',
  });
  const secondCookie = secondLogin.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await post('login-required', { required: false }, secondCookie)).status, 200);
  const development = await upgrade();
  assert.match(development.reply, /^HTTP\/1.1 101/);
  const developmentClosed = once(development.client, 'close');
  assert.equal((await post('login-required', { required: true })).status, 200);
  await developmentClosed;
  const protectedAgain = await upgrade();
  assert.match(protectedAgain.reply, /^HTTP\/1.1 403/);
  protectedAgain.client.destroy();
});
