import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import {
  createNodeApplicationOrigin,
  startPublicNodeOrigin,
  startPublicPythonOrigin,
} from '../../src/modules/host/public-node-origin.mjs';

const id = 'node-' + 'a'.repeat(32);
const other = 'node-' + 'b'.repeat(32);

async function fixture(t, name) {
  const server = http.createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    res.writeHead(201, {
      'content-type': 'application/json',
      'set-cookie': ['app=example; HttpOnly', 'pockethost_panel_session=fixture; Path=/api/v1'],
      'x-pockethost-ready': 'private-fixture',
    });
    res.end(
      JSON.stringify({
        name,
        path: req.url,
        method: req.method,
        body: Buffer.concat(parts).toString(),
        headers: req.headers,
      }),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => close(server));
  return server.address().port;
}

function close(server) {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
}

function request(origin, route, method = 'GET', headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: origin.address().port, path: route, method, headers },
      (res) => {
        const parts = [];
        res.on('data', (part) => parts.push(part));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(parts).toString(),
          }),
        );
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

test('Node origin proxies dynamic HTTP only to its exact owned project', async (t) => {
  const port = await fixture(t, 'first');
  const origin = await startPublicNodeOrigin({
    projectId: id,
    resolveOwnedNode: (projectId) => ({ projectId, port }),
  });
  t.after(() => close(origin));
  assert.equal(origin.address().address, '127.0.0.1');
  const result = await request(
    origin,
    '/api/items?limit=2',
    'POST',
    {
      'content-type': 'application/json',
      authorization: 'Bearer app-session',
      cookie: 'app=example; pockethost_panel_session=' + 'a'.repeat(64),
      'x-pockethost-intent': 'must-not-forward',
      'x-forwarded-for': 'must-not-forward',
    },
    '{"name":"example"}',
  );
  assert.equal(result.status, 201);
  const seen = JSON.parse(result.body);
  assert.equal(seen.name, 'first');
  assert.equal(seen.path, '/api/items?limit=2');
  assert.equal(seen.method, 'POST');
  assert.equal(seen.body, '{"name":"example"}');
  assert.equal(seen.headers.authorization, 'Bearer app-session');
  assert.equal(seen.headers.cookie, 'app=example');
  assert.equal(seen.headers.host, '127.0.0.1:' + port);
  assert.equal(seen.headers['x-pockethost-intent'], undefined);
  assert.equal(seen.headers['x-forwarded-for'], undefined);
  assert.equal(result.headers['x-pockethost-ready'], undefined);
  assert.deepEqual(result.headers['set-cookie'], ['app=example; HttpOnly']);
});

test('origins isolate projects and reject missing ownership or reserved readiness', async (t) => {
  const first = await fixture(t, 'first');
  const second = await fixture(t, 'second');
  let target = { projectId: id, port: first };
  const a = await startPublicNodeOrigin({ projectId: id, resolveOwnedNode: () => target });
  t.after(() => close(a));
  const b = await startPublicNodeOrigin({
    projectId: other,
    resolveOwnedNode: () => ({ projectId: other, port: second }),
  });
  t.after(() => close(b));
  assert.equal(JSON.parse((await request(a, '/')).body).name, 'first');
  assert.equal(JSON.parse((await request(b, '/')).body).name, 'second');
  for (const route of [
    '/__pockethost/ready',
    '/%5f%5fpockethost/ready',
    '/a/../__pockethost/ready',
  ]) {
    assert.equal((await request(a, route)).status, 404);
  }
  assert.equal((await request(a, '/', 'TRACE')).status, 405);
  target = { projectId: other, port: second };
  assert.equal((await request(a, '/')).status, 503);
  target = null;
  assert.equal((await request(a, '/')).status, 503);
  assert.equal(JSON.parse((await request(b, '/')).body).name, 'second');
  await assert.rejects(
    startPublicNodeOrigin({ projectId: 'foreign', resolveOwnedNode: () => target }),
    RangeError,
  );
});

test('shared application transport honors LAN admission before resolving or forwarding', async (t) => {
  const port = await fixture(t, 'lan');
  let calls = 0;
  let target = { projectId: id, port };
  const origin = createNodeApplicationOrigin({
    allowRequest: (req) => (req.headers.origin === 'http://foreign.test' ? 403 : 200),
    resolveTarget: () => {
      calls++;
      return target;
    },
  });
  origin.listen(0, '127.0.0.1');
  await once(origin, 'listening');
  t.after(() => close(origin));
  assert.equal((await request(origin, '/', 'GET', { origin: 'http://foreign.test' })).status, 403);
  assert.equal(calls, 0);
  assert.equal(JSON.parse((await request(origin, '/app.js')).body).path, '/app.js');
  const post = await request(origin, '/api/v1/items', 'POST', {}, '{"test":true}');
  assert.equal(JSON.parse(post.body).body, '{"test":true}');
  target = null;
  assert.equal((await request(origin, '/')).status, 503);
});

test('Python public origin reuses transport and reattests exact project before forwarding', async (t) => {
  const port = await fixture(t, 'python');
  const projectId = 'python-' + 'a'.repeat(32);
  let target = { projectId, port };
  const origin = await startPublicPythonOrigin({ projectId, resolveOwnedPython: () => target });
  t.after(() => close(origin));
  assert.equal(origin.address().address, '127.0.0.1');
  assert.equal(
    JSON.parse((await request(origin, '/api/items', 'POST', {}, '{}')).body).name,
    'python',
  );
  const reserved = await request(origin, '/api/v1/items', 'GET', {
    cookie: 'pockethost_panel_session=' + 'b'.repeat(64),
  });
  assert.equal(JSON.parse(reserved.body).headers.cookie, undefined);
  assert.deepEqual(reserved.headers['set-cookie'], ['app=example; HttpOnly']);
  assert.equal((await request(origin, '/__pockethost/ready')).status, 404);
  target = { projectId: id, port };
  assert.equal((await request(origin, '/')).status, 503);
  await assert.rejects(
    startPublicPythonOrigin({ projectId: id, resolveOwnedPython: () => target }),
    RangeError,
  );
});
