import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import test from 'node:test';
import {
  createNodeApplicationOrigin,
  createPythonApplicationOrigin,
} from '../../src/modules/host/public-node-origin.mjs';
import { configuredPythonLanContainer } from '../../src/modules/host/python-lan-origin.mjs';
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
