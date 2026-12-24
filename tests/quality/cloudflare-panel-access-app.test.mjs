import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { CloudflareAccountHost } from '../../src/modules/host/cloudflare-account.ts';

test('pilot creates only a new owner-only Access application, and protects against replay', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-owner-access-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const account = 'a'.repeat(32), zone = 'b'.repeat(32), host = 'panel.dlugostoi.pl';
  const provider = 'fedcba98-7654-4abc-8def-1234567890ab';
  const appId = '12345678-9abc-4def-8abc-1234567890ab';
  const owner = 'owner@example.test';
  const payload = (result) => Response.json({ success: true, result });
  writeFileSync(join(temp, 'cloudflare-account.json'), JSON.stringify({
    token: 'synthetic_a8_access_write_fixture_only', account: { id: account, name: 'Isolated fixture' }, zone: null,
  }), { mode: 0o600 });
  const calls = [];
  let created;
  const agent = new CloudflareAccountHost(temp, async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.cloudflare.com');
    const p = url.pathname;
    calls.push([init.method, p]);
    if (init.method === 'POST') {
      assert.equal(p, '/client/v4/accounts/' + account + '/access/apps');
      const body = JSON.parse(init.body);
      assert.equal(body.domain, host);
      assert.deepEqual(body.allowed_idps, [provider]);
      assert.equal(body.options_preflight_bypass, false);
      assert.deepEqual(body.policies[0].include, [{ email: { email: owner } }]);
      assert.equal(body.policies[0].decision, 'allow');
      created = { ...body, id: appId, aud: 'c'.repeat(64) };
      return payload(created);
    }
    assert.equal(init.method, 'GET');
    if (p.endsWith('/organizations')) return payload({ auth_domain: 'fixture-team.cloudflareaccess.com' });
    if (p.endsWith('/identity_providers')) return payload([{ type: 'cloudflare', id: provider, config: { restrict_to_account_members: true } }]);
    if (p.endsWith('/apps')) return payload([]);
    if (p.endsWith('/apps/' + appId)) return payload(created);
    if (p.endsWith('/policies')) return payload(created.policies);
    if (p.endsWith('/members')) return payload([{ status: 'accepted', roles: [{ name: 'Super Administrator - All Privileges' }], user: { email: owner } }]);
    if (p.endsWith('/zones')) return payload([{ id: zone, name: 'dlugostoi.pl', account: { id: account } }]);
    if (p.endsWith('/dns_records')) return payload([]);
    assert.fail('Unexpected path');
  });
  assert.deepEqual(await agent.prepareOwnerPanelPilot(), { ownerOnly: true, exactHostname: host, published: false });
  const raw = readFileSync(join(temp, 'panel-access-pilot-v1.json'), 'utf8');
  assert.equal(JSON.parse(raw).status, 'verified');
  assert.equal(raw.includes(owner), false);
  await assert.rejects(agent.prepareOwnerPanelPilot(), /reconcile-existing-receipt/);
  assert.equal(calls.filter(([method]) => method === 'POST').length, 1);
});
