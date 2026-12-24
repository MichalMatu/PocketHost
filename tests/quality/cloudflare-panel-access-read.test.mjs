import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { CloudflareAccountHost } from '../../src/modules/host/cloudflare-account.ts';

test('panel readiness is GET-only on the selected account and detects overlapping Access applications', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-access-read-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const account = 'a'.repeat(32);
  writeFileSync(join(temp, 'cloudflare-account.json'), JSON.stringify({
    token: 'synthetic_a8_access_read_only_fixture', account: { id: account, name: 'Isolated fixture' }, zone: null,
  }), { mode: 0o600 });
  const expected = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/';
  let resultDomain = 'other.example.test';
  let reads = 0;
  const host = new CloudflareAccountHost(temp, async (input, init) => {
    const url = new URL(input);
    assert.ok(url.href.startsWith(expected));
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    reads++;
    if (url.pathname.endsWith('/organizations')) return Response.json({ success: true, result: { auth_domain: 'fixture-team.cloudflareaccess.com' } });
    if (url.pathname.endsWith('/identity_providers')) return Response.json({ success: true, result: [
      { type: 'onetimepin' }, { type: 'cloudflare', config: { restrict_to_account_members: true } },
    ] });
    if (url.pathname.endsWith('/members')) return Response.json({ success: true, result: [
      { status: 'accepted', roles: [{ name: 'Super Administrator - All Privileges' }], user: { email: 'owner@example.test' } },
    ] });
    assert.ok(url.pathname.endsWith('/apps'));
    return Response.json({ success: true, result: [{ type: 'self_hosted', destinations: [{ uri: resultDomain }] }], result_info: { total_pages: 1 } });
  });
  assert.deepEqual(await host.readPanelPilotAccess('panel.example.test'),
    { issuer: 'https://fixture-team.cloudflareaccess.com', oneTimePin: true, overlap: false, presentProviders: 2, restrictedCloudflare: 1 });
  resultDomain = '*.example.test/path';
  assert.equal((await host.readPanelPilotAccess('panel.example.test')).overlap, true);
  assert.deepEqual(await host.readPanelAccountOwnerEligibility(), { soleAcceptedSuperAdmin: true });
  assert.equal(reads, 7);
});
