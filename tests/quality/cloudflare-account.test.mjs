import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CloudflareAccountHost } from '../../src/modules/host/cloudflare-account.ts';

const token = 'fixture-token-not-a-real-credential';
const account = { id: 'a'.repeat(32), name: 'Fixture account' };
const zone = { id: 'b'.repeat(32), name: 'example.test', account };
const tunnel = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Fixture tunnel',
  secret: token,
};
function fixture(t) {
  const parent = mkdtempSync(path.join(os.tmpdir(), 'cf3-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const directory = path.join(parent, 'private');
  const calls = [];
  let fail = false;
  const host = new CloudflareAccountHost(directory, async (url, options) => {
    assert.equal(url.origin, 'https://api.cloudflare.com');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    calls.push(url.pathname);
    if (fail) return new Response('{}', { status: 403 });
    const data = url.pathname.endsWith('/accounts')
      ? [account]
      : url.pathname.endsWith('/zones')
        ? [zone]
        : [tunnel];
    return Response.json({ success: true, result: data, result_info: { total_pages: 1 } });
  });
  return {
    host,
    calls,
    directory,
    refuse: () => {
      fail = true;
    },
  };
}

test('CF3 only reads remote inventory after explicit action and projects no credentials', async (t) => {
  const { host, calls, directory } = fixture(t);
  assert.deepEqual(host.status(), { configured: false, account: null, zone: null });
  assert.equal(calls.length, 0);
  const observed = await host.test(token);
  assert.equal(observed.account.id, account.id);
  assert.deepEqual(observed.tunnels, [{ id: tunnel.id, name: tunnel.name }]);
  assert.equal(JSON.stringify(observed).includes(token), false);
  assert.equal(host.status().configured, false);
  const saved = await host.save(token, account.id, zone.id);
  assert.equal(saved.configured, true);
  assert.equal(saved.zone.id, zone.id);
  assert.equal(JSON.stringify(saved).includes(token), false);
  assert.equal(statSync(path.join(directory, 'cloudflare-account.json')).mode & 0o777, 0o600);
  assert.equal((await host.test()).account.id, account.id);
  const before = calls.length;
  assert.equal(host.remove().configured, false);
  assert.equal(calls.length, before);
});

test('CF3 invalid token, foreign selection and API rejection preserve configuration', async (t) => {
  const { host, calls, refuse } = fixture(t);
  await assert.rejects(host.test('wrong'));
  assert.equal(calls.length, 0);
  await host.save(token, account.id, zone.id);
  await assert.rejects(host.save(token, 'c'.repeat(32), zone.id));
  await assert.rejects(host.save(token, account.id, 'c'.repeat(32)));
  refuse();
  await assert.rejects(host.test());
  assert.equal(host.status().zone.id, zone.id);
});

test('CF3 account-only configuration persists and can clear a previous default zone', async (t) => {
  const { host, calls, directory } = fixture(t);
  await host.save(token, account.id, zone.id);
  const updated = await host.save(undefined, account.id, '');
  assert.equal(updated.configured, true);
  assert.equal(updated.zone, null);
  const before = calls.length;
  const reopened = new CloudflareAccountHost(directory, async () => {
    assert.fail('Local readback must not call Cloudflare');
  });
  assert.deepEqual(reopened.status(), { configured: true, account, zone: null });
  assert.equal(calls.length, before);
});

test('CF3 local readback refuses non-regular or oversized records without remote calls', (t) => {
  const { host, calls, directory } = fixture(t);
  mkdirSync(directory, { mode: 0o700 });
  const file = path.join(directory, 'cloudflare-account.json');
  writeFileSync(file, 'x'.repeat(4097), { mode: 0o600 });
  assert.throws(() => host.status(), /cloudflare-storage-unavailable/);
  rmSync(file);
  // Private disposable fixture; no reader or writer is attached to the FIFO.
  execFileSync('mkfifo', ['-m', '600', file], { timeout: 5000 });
  assert.throws(() => host.status(), /cloudflare-storage-unavailable/);
  assert.equal(calls.length, 0);
});
