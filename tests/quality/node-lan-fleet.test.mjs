import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createGateway } from '../../src/modules/host/lan-gateway.mjs';
import { resolveNodeLanPort } from '../../src/modules/host/node-lan-origin.mjs';
import {
  observeOwnedNodeReadiness,
  selectUnreservedNodePort,
} from '../../src/modules/host/node-runit-probes.ts';
import { FIRST_PORT, PORT_COUNT } from '../../src/modules/host/node-runit-records.ts';
import { createNodeApplicationOrigin } from '../../src/modules/host/public-node-origin.mjs';

const bind = '127.0.0.1';

async function listen(t, server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, bind, () => {
      server.off('error', reject);
      resolve();
    });
  });
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return server.address().port;
}

async function read(port, route = '/', method = 'GET') {
  const response = await fetch('http://' + bind + ':' + port + route, {
    method,
    signal: AbortSignal.timeout(5000),
  });
  return { status: response.status, body: await response.text() };
}

test('eight allocations skip occupied and reserved ports without live binds', async () => {
  const reserved = new Set([FIRST_PORT + 1]);
  const occupied = new Set([FIRST_PORT, FIRST_PORT + 3]);
  const allocated = [];
  for (let index = 0; index < 8; index++) {
    const port = await selectUnreservedNodePort(reserved, async (candidate) => {
      assert.equal(reserved.has(candidate), false);
      return !occupied.has(candidate);
    });
    allocated.push(port);
    reserved.add(port);
  }
  const expected = [2, 4, 5, 6, 7, 8, 9, 10].map((offset) => FIRST_PORT + offset);
  assert.deepEqual(allocated, expected);
  const inspected = [];
  await assert.rejects(
    selectUnreservedNodePort(reserved, async (candidate) => {
      inspected.push(candidate);
      return false;
    }),
    /No unreserved loopback Node port/,
  );
  assert.equal(new Set(inspected).size, PORT_COUNT - reserved.size);
  assert.equal(inspected.length, PORT_COUNT - reserved.size);
  assert.ok(inspected.every((port) => !reserved.has(port)));
});

test('eight Node origins preserve exact identity across failure and release change', async (t) => {
  const projects = [];
  const records = new Map();
  const applications = [];
  const origins = [];
  const targetCalls = [];
  const resolver = {
    projects: () => projects,
    readRecord: (id) => records.get(id),
    target: async (id) => {
      targetCalls.push(id);
      const record = records.get(id);
      const ready = await observeOwnedNodeReadiness(record.port, record.nonce, 2000);
      return ready === true ? { projectId: id, port: record.port } : null;
    },
  };
  for (let index = 0; index < 8; index++) {
    const id = 'node-' + (index + 1).toString(16).padStart(32, '0');
    const app = { id, release: 'initial', nonce: (index + 1).toString(16).padStart(48, '0') };
    const port = await listen(
      t,
      createServer((request, response) => {
        if (request.url === '/__pockethost/ready') {
          response.writeHead(200, { 'x-pockethost-ready': app.nonce });
          response.end();
          return;
        }
        response.end(JSON.stringify({ id: app.id, release: app.release, route: request.url }));
      }),
    );
    projects.push({ id });
    applications.push(app);
    records.set(id, { port, nonce: app.nonce });
    origins.push(
      await listen(
        t,
        createNodeApplicationOrigin({ resolveTarget: () => resolveNodeLanPort(port, resolver) }),
      ),
    );
  }
  assert.equal(new Set(origins).size, 8);

  const staticPort = await listen(
    t,
    createServer((_request, response) => response.end('unchanged static content')),
  );
  const staticGateway = await listen(
    t,
    createGateway({
      bind,
      mask: '255.0.0.0',
      admin: false,
      port: 0,
      testUpstreamPort: staticPort,
    }),
  );
  async function checkFleet(blocked = []) {
    const results = await Promise.all(origins.map((port) => read(port, '/api/items?limit=2')));
    for (const [index, result] of results.entries()) {
      if (blocked.includes(index)) {
        assert.equal(result.status, 503);
        assert.equal(result.body, '');
      } else {
        assert.equal(result.status, 200);
        assert.deepEqual(JSON.parse(result.body), {
          id: applications[index].id,
          release: applications[index].release,
          route: '/api/items?limit=2',
        });
      }
    }
    assert.deepEqual(await read(staticGateway), { status: 200, body: 'unchanged static content' });
  }

  await checkFleet();
  const expectedIds = projects.map(({ id }) => id).sort();
  assert.deepEqual(targetCalls.slice().sort(), expectedIds);

  // A stale readiness nonce blocks only the changing application.
  const changed = applications[3];
  changed.release = 'replacement';
  changed.nonce = 'f'.repeat(48);
  await checkFleet([3]);
  records.get(changed.id).nonce = changed.nonce;
  await checkFleet();

  // An ambiguous assignment may not choose either owner or forward to the wrong application.
  const second = applications[5];
  const original = records.get(second.id).port;
  records.get(second.id).port = records.get(changed.id).port;
  targetCalls.length = 0;
  await checkFleet([3, 5]);
  assert.ok(!targetCalls.includes(changed.id));
  assert.ok(!targetCalls.includes(second.id));
  records.get(second.id).port = original;
  await checkFleet();
  assert.equal((await read(staticGateway, '/', 'POST')).status, 405);
});
