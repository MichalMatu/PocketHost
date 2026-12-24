import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { CloudflareAccountHost } from '../../src/modules/host/cloudflare-account.ts';

test('private pilot policy stays closed for pending receipt and for an altered live application', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-verified-panel-policy-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const accountId = 'a'.repeat(32), hostname = 'panel.dlugostoi.pl';
  const providerId = 'fedcba98-7654-4abc-8def-1234567890ab';
  const appId = '12345678-9abc-4def-8abc-1234567890ab';
  const issuer = 'https://fixture-team.cloudflareaccess.com';
  const audience = 'c'.repeat(64), owner = 'owner@example.test';
  const name = 'PocketHost panel.dlugostoi.pl owner pilot';
  const record = { version: 1, hostname, name, accountId, providerId, appId, issuer, audience };
  const save = status => writeFileSync(join(temp, 'panel-access-pilot-v1.json'), JSON.stringify({ ...record, status }), { mode: 0o600 });
  writeFileSync(join(temp, 'cloudflare-account.json'), JSON.stringify({
    token: 'synthetic_a8_access_policy_read_only', account: { id: accountId, name: 'Isolated fixture' }, zone: null,
  }), { mode: 0o600 });
  let calls = 0, bypass = false;
  const host = new CloudflareAccountHost(temp, async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.cloudflare.com');
    assert.equal(init.method, 'GET');
    calls++;
    const p = url.pathname;
    const result = p.endsWith('/members') ? [{ status: 'accepted', roles: [{ name: 'Super Administrator - All Privileges' }], user: { email: owner } }]
      : p.endsWith('/organizations') ? { auth_domain: new URL(issuer).hostname }
      : p.endsWith('/identity_providers/' + providerId) ? { id: providerId, type: 'cloudflare', config: { restrict_to_account_members: true } }
      : p.endsWith('/apps/' + appId) ? { id: appId, name, type: 'self_hosted', domain: hostname, aud: audience,
          allowed_idps: [providerId], options_preflight_bypass: bypass }
      : p.endsWith('/policies') ? [{ name: 'PocketHost owner only', decision: 'allow', include: [{ email: { email: owner } }] }]
      : assert.fail('Unexpected path');
    return Response.json({ success: true, result });
  });
  assert.equal(await host.loadVerifiedPanelPilotPolicy(), null);
  save('pending');
  assert.equal(await host.loadVerifiedPanelPilotPolicy(), null);
  assert.equal(calls, 0);
  save('verified');
  assert.deepEqual(await host.loadVerifiedPanelPilotPolicy(), {
    origin: 'https://' + hostname, issuer, audience, accounts: [owner],
  });
  bypass = true;
  assert.equal(await host.loadVerifiedPanelPilotPolicy(), null);
});
