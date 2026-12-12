import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NamedPublicationStore } from '../../src/modules/host/named-publication-store.ts';
import { NamedPublicationHost } from '../../src/modules/host/named-publication-host.ts';
import {
  CloudflareNamedApi,
  NAMED_ORIGIN_SERVICE,
} from '../../src/modules/host/cloudflare-named-api.ts';

const accountId = 'a'.repeat(32);
const zoneId = 'b'.repeat(32);
const tunnelId = '00000000-0000-4000-8000-000000000001';
const site = 'site-' + '1'.repeat(32);
const node = 'node-' + '2'.repeat(32);
const python = 'python-' + '3'.repeat(32);

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'named-pub-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = new NamedPublicationStore(directory);
  const records = new Map();
  let config = {};
  let tunnel = null;
  let creates = 0;
  let nextRecord = 0;
  let failDns = false;
  let activeQuick = false;
  let online = true;
  const api = new CloudflareNamedApi(
    accountId,
    async (route, method, query, body) => {
      if (route.endsWith('/cfd_tunnel')) {
        if (method === 'GET') return { result: tunnel ? [tunnel] : [] };
        creates++;
        tunnel = { id: tunnelId, name: body.name, config_src: 'cloudflare' };
        return { result: tunnel };
      }
      if (route.endsWith('/token')) return { result: 'fixture-connector-token-123456789' };
      if (route.endsWith('/configurations')) {
        if (method === 'PUT') config = structuredClone(body.config);
        return { result: { tunnel_id: tunnelId, config } };
      }
      if (route.endsWith('/dns_records')) {
        if (method === 'GET') {
          return {
            result: [...records.values()].filter((item) => item.name === query['name.exact']),
            result_info: { total_pages: 1 },
          };
        }
        const id = (++nextRecord).toString(16).padStart(32, '0');
        const record = { id, ...body };
        records.set(id, record);
        if (failDns) throw Error('cloudflare-write-unknown');
        return { result: record };
      }
      if (method === 'DELETE') {
        const id = route.split('/').at(-1);
        assert.ok(records.delete(id));
        return { result: { id } };
      }
      return { result: tunnel };
    },
    async () => [{ id: zoneId, name: 'example.test' }],
  );
  const account = { status: () => ({ account: { id: accountId } }), namedApi: () => api };
  const connector = {
    ensure: async (id, token) => {
      assert.equal(id, tunnelId);
      assert.equal(await token(), 'fixture-connector-token-123456789');
    },
    status: () => 'running',
  };
  const origins = {
    ready: async () => online,
    quickActive: async () => activeQuick,
    ensureDispatcher: async () => {},
  };
  const makeHost = () =>
    new NamedPublicationHost(
      account,
      new NamedPublicationStore(directory),
      connector,
      origins,
      async () => true,
    );
  return {
    store,
    records,
    makeHost,
    getConfig: () => config,
    getCreates: () => creates,
    failDns: () => {
      failDns = true;
    },
    setQuick: () => {
      activeQuick = true;
    },
    setOffline: () => {
      online = false;
    },
  };
}

test('one tunnel serves all three runtimes; persisted state and independent removal', async (t) => {
  const f = fixture(t);
  const host = f.makeHost();
  await Promise.all([
    host.publish('site', site, zoneId, 'static'),
    host.publish('node', node, zoneId, 'node'),
    host.publish('python', python, zoneId, 'python'),
  ]);
  assert.equal(f.getCreates(), 1);
  assert.equal(f.records.size, 3);
  assert.equal(f.getConfig().ingress.length, 4);
  assert.equal(f.getConfig().ingress[0].service, NAMED_ORIGIN_SERVICE);
  const reopened = f.makeHost();
  f.setOffline();
  const states = await reopened.statuses();
  assert.equal(states.length, 3);
  assert.ok(
    states.every((item) => item.application === 'unavailable' && item.https === 'unverified'),
  );
  assert.equal(f.records.size, 3);
  await reopened.unpublish('node', node);
  assert.equal(f.records.size, 2);
  assert.deepEqual(
    (await reopened.statuses()).map((item) => item.siteId),
    [site, python],
  );
  assert.equal(f.getConfig().ingress.length, 3);
  await reopened.unpublish('site', site);
  await reopened.unpublish('python', python);
  assert.equal(f.records.size, 0);
  assert.deepEqual(f.getConfig().ingress, [{ service: 'http_status:404' }]);
});

test('reject active Quick Tunnel and foreign DNS before creating named tunnel', async (t) => {
  const f = fixture(t);
  const host = f.makeHost();
  f.records.set('c'.repeat(32), {
    id: 'c'.repeat(32),
    name: 'existing.example.test',
    type: 'A',
    content: '192.0.2.1',
    proxied: false,
  });
  await assert.rejects(host.publish('site', site, zoneId, 'existing'), /hostname-conflict/);
  f.setQuick();
  await assert.rejects(host.publish('site', site, zoneId, 'new'), /active-quick-publication/);
  assert.equal(f.getCreates(), 0);
  assert.equal(f.records.size, 1);
  assert.equal(f.store.read(), null);
});

test('unknown DNS creation response is read back and only own changes rolled back', async (t) => {
  const f = fixture(t);
  const host = f.makeHost();
  await host.publish('site', site, zoneId, 'keep');
  f.failDns();
  await assert.rejects(host.publish('node', node, zoneId, 'rollback'), /cloudflare-write-unknown/);
  assert.equal(f.records.size, 1);
  assert.equal([...f.records.values()][0].name, 'keep.example.test');
  assert.deepEqual(
    (await host.statuses()).map((item) => item.siteId),
    [site],
  );
  assert.deepEqual(
    f.getConfig().ingress.map((item) => item.hostname ?? item.service),
    ['keep.example.test', 'http_status:404'],
  );
});
