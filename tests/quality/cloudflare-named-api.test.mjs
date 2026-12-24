import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CloudflareNamedApi,
  NAMED_ORIGIN_SERVICE,
  publicationHostname,
} from '../../src/modules/host/cloudflare-named-api.ts';

const accountId = 'a'.repeat(32);
const zoneId = 'b'.repeat(32);
const recordId = 'c'.repeat(32);
const tunnelId = '00000000-0000-4000-8000-000000000001';
const publicationId = '00000000-0000-4000-8000-000000000002';
const name = 'pockethost-a8-' + tunnelId;
const hostname = 'app.example.test';
const owned = {
  id: recordId,
  name: hostname,
  type: 'CNAME',
  content: tunnelId + '.cfargotunnel.com',
  comment: 'PocketHost A8 publication ' + publicationId,
  proxied: true,
};
function fixture() {
  const calls = [];
  let records = [];
  const api = new CloudflareNamedApi(
    accountId,
    async (route, method, query, body) => {
      calls.push({ route, method, query, body });
      if (route.endsWith('/dns_records') && method === 'GET')
        return { result: records, result_info: { total_pages: 1 } };
      if (route.endsWith('/dns_records') && method === 'POST') {
        records = [{ id: recordId, ...body }];
        return { result: records[0] };
      }
      if (route.endsWith('/dns_records/' + recordId) && method === 'PATCH') {
        records = records.map((record) =>
          record.id === recordId ? { ...record, ...body } : record,
        );
        return { result: records.find((record) => record.id === recordId) };
      }
      if (route.endsWith('/dns_records/' + recordId) && method === 'DELETE') {
        records = [];
        return { result: { id: recordId } };
      }
      if (route.endsWith('/configurations') && method === 'GET')
        return { result: { tunnel_id: tunnelId, config: { 'warp-routing': { enabled: false } } } };
      if (route.endsWith('/configurations') && method === 'PUT') return { result: {} };
      const tunnel = { id: tunnelId, name, config_src: 'cloudflare', status: 'inactive' };
      if (route.endsWith('/token')) return { result: 'fixture-connector-token-123456789' };
      if (route.endsWith('/cfd_tunnel') && method === 'GET') return { result: [tunnel] };
      return { result: tunnel };
    },
    async () => [{ id: zoneId, name: 'example.test' }],
  );
  return { api, calls, setRecords: (value) => (records = value) };
}

test('Named tunnel API projects identity and sends remote configuration with catch-all', async () => {
  const { api, calls } = fixture();
  assert.equal((await api.createTunnel(name)).id, tunnelId);
  assert.equal(calls[0].body.config_src, 'cloudflare');
  assert.equal((await api.findTunnel(name)).id, tunnelId);
  assert.equal((await api.readTunnel(tunnelId, name)).name, name);
  assert.equal(await api.connectorToken(tunnelId, name), 'fixture-connector-token-123456789');
  const config = await api.configuration(tunnelId);
  await api.setIngress(tunnelId, config, [
    { hostname, service: NAMED_ORIGIN_SERVICE },
    { hostname: 'other.example.test', service: NAMED_ORIGIN_SERVICE },
  ]);
  assert.deepEqual(calls.at(-1).body.config, {
    'warp-routing': { enabled: false },
    ingress: [
      { hostname, service: NAMED_ORIGIN_SERVICE },
      { hostname: 'other.example.test', service: NAMED_ORIGIN_SERVICE },
      { service: 'http_status:404' },
    ],
  });
  await assert.rejects(
    api.setIngress(tunnelId, config, [{ hostname, service: 'ssh://127.0.0.1:8022' }]),
  );
  await assert.rejects(api.createTunnel('foreign-tunnel'));
});

test('DNS creates a proxied owned CNAME and deletes only an exact identity', async () => {
  const { api, calls, setRecords } = fixture();
  const created = await api.createDns(zoneId, hostname, tunnelId, publicationId);
  assert.equal(created.id, recordId);
  assert.equal(created.proxied, true);
  assert.equal(calls.at(-1).body.comment, owned.comment);
  await assert.rejects(
    api.createDns(zoneId, hostname, tunnelId, publicationId),
    /hostname-conflict/,
  );
  setRecords([{ ...owned, comment: 'foreign' }]);
  await assert.rejects(
    api.removeDns(zoneId, hostname, recordId, tunnelId, publicationId),
    /identity-mismatch/,
  );
  assert.equal(calls.at(-1).method, 'GET');
  setRecords([owned]);
  await api.removeDns(zoneId, hostname, recordId, tunnelId, publicationId);
  assert.equal(calls.at(-1).method, 'DELETE');
  await api.removeDns(zoneId, hostname, recordId, tunnelId, publicationId);
  assert.equal(calls.at(-1).method, 'GET');
  await assert.rejects(
    api.createDns(zoneId, 'foreign.test', tunnelId, publicationId),
    /zone-mismatch/,
  );
});

test('hostname supports apex and subdomain, refuses wildcard and malformed labels', () => {
  assert.equal(publicationHostname('example.test', ''), 'example.test');
  assert.equal(publicationHostname('example.test', 'APP'), hostname);
  assert.throws(() => publicationHostname('example.test', '*'));
  assert.throws(() => publicationHostname('example.test', 'bad..name'));
});

test('reviewed existing CNAME repoints only exact ID and can restore without deleting', async () => {
  const { api, calls, setRecords } = fixture();
  const prior = {
    ...owned,
    content: '00000000-0000-4000-8000-000000000003.cfargotunnel.com',
    comment: 'old origin',
  };
  const unrelated = {
    id: 'd'.repeat(32),
    name: hostname,
    type: 'CAA',
    content: null,
    comment: null,
    proxied: false,
  };
  setRecords([prior, unrelated]);
  await assert.rejects(
    api.createDns(zoneId, hostname, tunnelId, publicationId),
    /hostname-conflict/,
  );
  await assert.rejects(
    api.transferExistingDns(
      zoneId,
      hostname,
      { ...prior, comment: 'wrong' },
      tunnelId,
      publicationId,
    ),
    /identity-mismatch/,
  );
  assert.equal(
    calls.some((x) => x.method === 'PATCH'),
    false,
  );
  const moved = await api.transferExistingDns(zoneId, hostname, prior, tunnelId, publicationId);
  assert.equal(moved.id, prior.id);
  assert.equal(moved.content, owned.content);
  assert.equal(moved.comment, owned.comment);
  const patch = calls.find((x) => x.method === 'PATCH');
  assert.deepEqual(Object.keys(patch.body).sort(), ['comment', 'content']);
  await api.restoreExistingDns(zoneId, hostname, prior, tunnelId, publicationId);
  assert.deepEqual(await api.records(zoneId, hostname), [prior, unrelated]);
  assert.equal(
    calls.some((x) => x.method === 'DELETE'),
    false,
  );
});
