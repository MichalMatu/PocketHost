import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { CloudflareAccountHost } from '../../src/modules/host/cloudflare-account.ts';

test('manually created Access app is adopted locally only after verifying exact owner and live provider', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-manual-access-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const accountId = 'a'.repeat(32), hostname = 'panel.dlugostoi.pl';
  const providerId = 'fedcba98-7654-4abc-8def-1234567890ab';
  const appId = '12345678-9abc-4def-8abc-1234567890ab';
  const name = 'PocketHost panel.dlugostoi.pl owner pilot', owner = 'owner@example.test';
  const receipt = join(temp, 'panel-access-pilot-v1.json');
  writeFileSync(receipt, JSON.stringify({ version: 1, status: 'pending', accountId, hostname, name }), { mode: 0o600 });
  writeFileSync(join(temp, 'cloudflare-account.json'), JSON.stringify({
    token: 'synthetic_a8_manual_access_fixture', account: { id: accountId, name: 'Isolated fixture' }, zone: null,
  }), { mode: 0o600 });
  const app = { id: appId, name, type: 'self_hosted', domain: hostname, aud: 'b'.repeat(64), allowed_idps: [providerId] };
  let admittedOwner = 'other@example.test';
  const host = new CloudflareAccountHost(temp, async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.cloudflare.com');
    assert.equal(init.method, 'GET');
    const p = url.pathname;
    const result = p.endsWith('/members') ? [{ status: 'accepted', roles: [{ name: 'Super Administrator' }], user: { email: owner } }]
      : p.endsWith('/organizations') ? { auth_domain: 'fixture-team.cloudflareaccess.com' }
      : p.endsWith('/apps') ? [app]
      : p.endsWith('/apps/' + appId) ? app
      : p.endsWith('/identity_providers/' + providerId) ? { id: providerId, type: 'cloudflare', config: { restrict_to_account_members: true } }
      : p.endsWith('/policies') ? [{ name: 'PocketHost owner only', decision: 'allow', include: [{ email: { email: admittedOwner } }] }]
      : assert.fail('Unexpected path');
    return Response.json({ success: true, result });
  });
  assert.deepEqual(await host.reconcileOwnerCreatedPanelAccess(), { verified: false, writes: 0 });
  assert.equal(JSON.parse(readFileSync(receipt)).status, 'pending');
  admittedOwner = owner;
  assert.deepEqual(await host.reconcileOwnerCreatedPanelAccess(), { verified: true, writes: 0 });
  const saved = readFileSync(receipt, 'utf8');
  assert.equal(JSON.parse(saved).status, 'verified');
  assert.equal(saved.includes(owner), false);
  await assert.rejects(host.reconcileOwnerCreatedPanelAccess(), /manual-reconcile-refused/);
});
