import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  closePythonTraffic,
  observePythonTraffic,
  readPythonTraffic,
} from '../../src/modules/host/python-traffic.ts';
import test from 'node:test';
import {
  createNodeApplicationOrigin,
  createPythonApplicationOrigin,
} from '../../src/modules/host/public-node-origin.mjs';
import { configuredPythonLanContainer } from '../../src/modules/host/python-lan-origin.ts';
import { pythonLanPort, setPythonLanPort } from '../../src/modules/host/python-lan-ports.ts';
import { nodeLanPort } from '../../src/modules/host/node-lan-ports.ts';

const id = 'python-' + 'a'.repeat(32);
const nodeId = 'node-' + 'a'.repeat(32);

async function listen(t, server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });
  return server.address().port;
}

function call(port, route = '/', method = 'GET', body = '') {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: route,
        method,
        headers: {
          'x-pockethost-node-owner': 'fixture-admin',
          'content-length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode, data }));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('Fixture HTTP timeout')));
    req.end(body);
  });
}

test('Python origin forwards application HTTP only to an admitted target', async (t) => {
  const calls = [];
  const port = await listen(
    t,
    createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        calls.push([req.method, req.url, body, req.headers['x-pockethost-node-owner']]);
        res.end('fixture');
      });
    }),
  );
  let target = { projectId: id, port };
  let allowed = 200;
  const python = await listen(
    t,
    createPythonApplicationOrigin({ resolveTarget: () => target, allowRequest: () => allowed }),
  );
  const node = await listen(t, createNodeApplicationOrigin({ resolveTarget: () => target }));
  assert.deepEqual(await call(python, '/api/example?x=1', 'POST', 'data'), {
    status: 200,
    data: 'fixture',
  });
  assert.deepEqual(calls, [['POST', '/api/example?x=1', 'data', undefined]]);
  assert.equal((await call(node)).status, 503);
  assert.equal((await call(python, '/__pockethost/ready')).status, 404);
  target = { projectId: nodeId, port };
  assert.equal((await call(python)).status, 503);
  target = null;
  assert.equal((await call(python)).status, 503);
  target = { projectId: id, port };
  allowed = 403;
  assert.equal((await call(python)).status, 403);
  assert.equal(calls.length, 1);
});

test('Python LAN configuration and listener facts remain separate from Node', () => {
  const env = {
    POCKETHOST_ENABLE_OWNED_SITE_DEV: '1',
    POCKETHOST_NODE_ACCESS_MODE: 'trusted-lan',
    POCKETHOST_PYTHON_CONTAINER: 'fixture-python',
  };
  assert.equal(configuredPythonLanContainer(env), 'fixture-python');
  assert.equal(
    configuredPythonLanContainer({ ...env, POCKETHOST_NODE_ACCESS_MODE: 'protected' }),
    null,
  );
  assert.equal(
    configuredPythonLanContainer({ ...env, POCKETHOST_PYTHON_CONTAINER: '../invalid' }),
    null,
  );
  assert.equal(
    configuredPythonLanContainer({ ...env, POCKETHOST_ENABLE_OWNED_SITE_DEV: '0' }),
    null,
  );
  assert.equal(pythonLanPort(19400), null);
  setPythonLanPort(19400, true);
  try {
    assert.equal(pythonLanPort(19400), 19400);
    assert.equal(nodeLanPort(19400), null);
    assert.equal(pythonLanPort(19401), null);
    assert.throws(() => setPythonLanPort(19300, true), RangeError);
  } finally {
    setPythonLanPort(19400, false);
  }
  assert.equal(pythonLanPort(19400), null);
});

test('Python LAN traffic measures only admitted completed responses and retains project history', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-traffic-'));
  const folder = path.join(root, id);
  const other = path.join(root, 'python-' + 'b'.repeat(32));
  mkdirSync(folder, { mode: 0o700 });
  mkdirSync(other, { mode: 0o700 });
  t.after(async () => {
    await closePythonTraffic(folder);
    await closePythonTraffic(other);
    rmSync(root, { recursive: true, force: true });
  });
  const upstream = await listen(
    t,
    createServer((req, res) => {
      res.writeHead(req.url.startsWith('/missing') ? 404 : 200);
      res.end('hello');
    }),
  );
  let target = { projectId: id, port: upstream };
  const proxy = await listen(
    t,
    createPythonApplicationOrigin({
      resolveTarget: () => target,
      observeResponse: (resolved, req, res) =>
        observePythonTraffic(path.join(root, resolved.projectId), req, res),
    }),
  );
  assert.equal((await call(proxy, '/?private=secret')).status, 200);
  assert.equal((await call(proxy, '/missing')).status, 404);
  assert.equal((await call(proxy, '/', 'HEAD')).status, 200);
  assert.equal((await call(proxy, '/__pockethost/ready')).status, 404);
  target = { projectId: path.basename(other), port: upstream };
  assert.equal((await call(proxy, '/other')).status, 200);
  target = null;
  assert.equal((await call(proxy)).status, 503);
  await closePythonTraffic(folder);
  await closePythonTraffic(other);
  const a = readPythonTraffic(folder, '?range=7d', true);
  assert.equal(a.current, true);
  assert.equal(a.summary.requests, 3);
  assert.equal(a.summary.bytes, 10);
  assert.equal(a.summary.latency.samples, 3);
  assert.deepEqual(a.summary.statuses, [
    [200, 2],
    [404, 1],
  ]);
  assert.ok(!JSON.stringify(a).includes('secret'));
  assert.equal(readPythonTraffic(other, '', true).summary.requests, 1);
  const historical = readPythonTraffic(folder, '', false);
  assert.equal(historical.current, false);
  assert.equal(historical.summary.rps, null);
  assert.throws(() => readPythonTraffic(folder, '?range=bad', false), RangeError);
});
