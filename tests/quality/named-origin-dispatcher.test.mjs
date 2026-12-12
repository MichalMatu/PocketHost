import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { createNamedOriginDispatcher } from '../../src/modules/host/named-origin-dispatcher.ts';

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return server.address().port;
}

function request(port, hostname, route = '/', method = 'GET', body = '') {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: route,
        method,
        headers: {
          host: hostname,
          cookie: 'fixture=1',
          'x-forwarded-host': 'foreign.test',
          'x-pockethost-intent': 'must-not-forward',
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(Error('fixture timeout')));
    req.end(body);
  });
}

test('named dispatcher isolates three exact hostnames and retains HTTP semantics', async (t) => {
  const applications = [];
  for (const kind of ['site', 'node', 'python']) {
    const port = await listen(
      t,
      http.createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        res.writeHead(kind === 'site' ? 200 : 201, {
          'content-type': 'application/json',
          'set-cookie': 'app=fixture; HttpOnly',
        });
        res.end(
          JSON.stringify({
            kind,
            path: req.url,
            host: req.headers.host,
            forwarded: req.headers['x-forwarded-host'],
            proto: req.headers['x-forwarded-proto'],
            intent: req.headers['x-pockethost-intent'],
            cookie: req.headers.cookie,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      }),
    );
    applications.push({ kind, port, siteId: kind + '-' + 'a'.repeat(32) });
  }
  const publications = applications.map(({ kind, siteId }) => ({
    id: kind,
    kind,
    siteId,
    hostname: kind + '.example.test',
    desired: 'published',
    phase: 'published',
  }));
  let nodeReady = true;
  const resolveOwned = (kind, id) => {
    const app = applications.find((item) => item.kind === kind && item.siteId === id);
    return app ? { projectId: app.siteId, port: app.port } : null;
  };
  const origin = createNamedOriginDispatcher({
    readState: () => ({ publications }),
    resolveSite: (route) =>
      route === '/h2/' + applications[0].siteId + '/'
        ? { port: applications[0].port, path: '/' }
        : null,
    resolveOwnedNode: async (id) => (nodeReady ? resolveOwned('node', id) : null),
    resolveOwnedPython: async (id) => resolveOwned('python', id),
  });
  const port = await listen(t, origin);
  assert.equal(JSON.parse((await request(port, 'site.example.test')).body).kind, 'site');
  for (const kind of ['node', 'python']) {
    const hostname = kind + '.example.test';
    const result = await request(port, hostname, '/api/items?x=1', 'POST', 'fixture');
    assert.equal(result.status, 201);
    assert.deepEqual(result.headers['set-cookie'], ['app=fixture; HttpOnly']);
    assert.deepEqual(JSON.parse(result.body), {
      kind,
      path: '/api/items?x=1',
      host: hostname,
      forwarded: hostname,
      proto: 'https',
      cookie: 'fixture=1',
      body: 'fixture',
    });
  }
  assert.equal((await request(port, 'foreign.example.test')).status, 404);
  assert.equal((await request(port, 'node.example.test:8787')).status, 404);
  assert.equal((await request(port, 'python.example.test', '/__pockethost/ready')).status, 404);
  nodeReady = false;
  assert.equal((await request(port, 'node.example.test')).status, 503);
  publications[2].desired = 'stopped';
  assert.equal((await request(port, 'python.example.test')).status, 404);
  assert.equal((await request(port, 'site.example.test')).status, 200);
});
