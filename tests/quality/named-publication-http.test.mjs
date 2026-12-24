import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { serveNamedPublications } from '../../src/modules/host/named-publication-http.ts';

test('named HTTP admits only owner-approved exact runtime selections', async (t) => {
  const key = 'POCKETHOST_ENABLE_OWNED_SITE_DEV';
  const siteKey = 'POCKETHOST_ENABLE_USER_SITES_DEV';
  for (const flag of [key, siteKey]) {
    const previous = process.env[flag];
    process.env[flag] = '1';
    t.after(() => {
      if (previous === undefined) delete process.env[flag];
      else process.env[flag] = previous;
    });
  }
  const siteId = 'site-' + 'a'.repeat(32);
  const zoneId = 'b'.repeat(32);
  const calls = [];
  let authorized = false;
  const host = {
    zones: async () => [{ id: zoneId, name: 'example.test' }],
    statuses: async () => [],
    tunnelStatus: () => null,
    publish: async (...args) => calls.push(['publish', ...args]),
    unpublish: async (...args) => calls.push(['unpublish', ...args]),
  };
  const server = http.createServer((req, res) => {
    void serveNamedPublications(
      req,
      res,
      {
        kind: 'site',
        authorized,
        enabled: true,
        intent: 'public-static',
        serialize: async (job) => job(),
      },
      () => host,
    ).then((handled) => {
      if (!handled) {
        res.statusCode = 404;
        res.end();
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const root = 'http://127.0.0.1:' + server.address().port;
  const submit = (body, intent = 'public-static') =>
    fetch(root + '/named-publications', {
      method: 'POST',
      headers: {
        origin: root,
        'content-type': 'application/json',
        'x-pockethost-intent': intent,
      },
      body: JSON.stringify(body),
    });
  const selection = { action: 'publish', approved: true, siteId, zoneId, subdomain: 'fixture' };
  assert.equal((await submit(selection)).status, 403);
  authorized = true;
  assert.equal((await submit(selection, 'wrong')).status, 403);
  assert.equal((await submit({ ...selection, approved: false })).status, 400);
  assert.equal((await submit({ ...selection, siteId: 'node-' + 'a'.repeat(32) })).status, 400);
  assert.equal((await submit({ ...selection, port: 8787 })).status, 400);
  assert.deepEqual(calls, []);
  const zones = await fetch(root + '/named-zones');
  assert.deepEqual(await zones.json(), { zones: [{ id: zoneId, name: 'example.test' }] });
  assert.equal((await submit(selection)).status, 200);
  assert.equal((await submit({ action: 'unpublish', approved: true, siteId })).status, 200);
  assert.deepEqual(calls, [
    ['publish', 'site', siteId, zoneId, 'fixture'],
    ['unpublish', 'site', siteId],
  ]);
});
