import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';
import { PanelApproval, panelApprovalCode } from '../../src/modules/host/panel-auth-approval.ts';
import { createPanelAuthBoundary } from '../../src/modules/host/panel-auth-http.ts';
import { createGateway } from '../../src/modules/host/lan-gateway.mjs';

const proof = () => randomBytes(32).toString('hex');

test('host approval is exact, single use, generation-bound, expiring and refuses unsafe storage', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'panel-approval-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let now = 100000;
  const grant = new PanelApproval(join(root, 'account'), () => now);
  const a = panelApprovalCode('setup', proof());
  const b = panelApprovalCode('setup', proof());
  assert.equal(grant.ready('setup', a, 'unconfigured'), false);
  grant.approve('setup', a, 'unconfigured');
  assert.equal(grant.consume('setup', b, 'unconfigured'), false);
  assert.equal(grant.consume('recover', a, 'a'.repeat(32)), false);
  assert.equal(grant.consume('setup', a, 'unconfigured'), true);
  assert.equal(grant.consume('setup', a, 'unconfigured'), false);
  const old = 'a'.repeat(32);
  grant.approve('recover', a, old);
  assert.equal(grant.consume('recover', a, 'b'.repeat(32)), false);
  now += 600001;
  assert.equal(grant.ready('recover', a, old), false);
  rmSync(join(root, 'panel-auth-approval.json'));
  symlinkSync('/nonexistent', join(root, 'panel-auth-approval.json'));
  assert.throws(() => grant.approve('setup', a, 'unconfigured'));
});

test('actual gateway setup and recovery require host-approved browser proof, automatically sign in and revoke old sessions', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'panel-approval-http-'));
  const directory = join(root, 'account');
  const auth = new PanelAuth(directory);
  const approval = new PanelApproval(directory);
  let boundary;
  const server = createServer((req, res) => {
    void boundary.middleware(req, res, () => res.end('{"ok":true}'));
  });
  const listen = async (server) => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return server.address().port;
  };
  const rawPort = await listen(server);
  boundary = createPanelAuthBoundary(auth, rawPort, () => true, approval);
  const gateway = createGateway({
    bind: '127.0.0.1',
    mask: '255.0.0.0',
    admin: true,
    port: 0,
    testUpstreamPort: rawPort,
  });
  const origin = 'http://127.0.0.1:' + (await listen(gateway));
  t.after(async () => {
    for (const s of [gateway, server]) {
      s.closeAllConnections();
      await new Promise((resolve) => s.close(resolve));
    }
    rmSync(root, { recursive: true, force: true });
  });
  const api = '/api/v1/panel-auth/';
  const post = (route, data, host = origin, headers = {}) =>
    fetch(host + api + route, {
      method: 'POST',
      headers: {
        origin: host,
        'content-type': 'application/json',
        'x-pockethost-intent': 'panel-auth',
        ...headers,
      },
      body: JSON.stringify(data),
    });
  const get = (route, cookie) => fetch(origin + route, { headers: { cookie } });
  const first = randomBytes(24).toString('hex');
  const next = randomBytes(24).toString('hex');
  const a = proof(),
    other = proof(),
    recovery = proof();
  const setup = { action: 'setup', proof: a };
  const create = { ...setup, username: 'owner', password: first };
  const denied = await post('activate', create);
  assert.equal(denied.status, 403);
  const pending = await (await post('approval', setup)).json();
  assert.equal(pending.approved, false);
  assert.equal(pending.code, panelApprovalCode('setup', a));
  assert.equal(auth.state(), 'unconfigured');
  approval.approve('setup', pending.code, auth.approvalBinding('setup'));
  assert.equal((await post('activate', { ...create, proof: other })).status, 403);
  assert.equal((await post('activate', { ...create, proof: pending.code })).status, 403);
  assert.equal((await post('activate', create, 'http://127.0.0.1:' + rawPort)).status, 403);
  assert.equal(
    (await post('activate', create, origin, { origin: 'http://foreign.test' })).status,
    403,
  );
  assert.equal((await (await post('approval', setup)).json()).approved, true);
  const created = await post('activate', create);
  assert.equal(created.status, 200);
  assert.equal((await created.json()).authenticated, true);
  const cookie = created.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await get('/api/v1/fixture', cookie)).status, 200);
  assert.equal((await post('activate', create)).status, 409);
  const recover = { action: 'recover', proof: recovery, username: 'owner', password: next };
  assert.equal((await post('activate', recover)).status, 403);
  const requested = await (await post('approval', { action: 'recover', proof: recovery })).json();
  approval.approve('recover', requested.code, auth.approvalBinding('recover'));
  const recovered = await post('activate', recover);
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json()).authenticated, true);
  assert.equal((await get('/api/v1/fixture', cookie)).status, 401);
  assert.equal((await post('activate', recover)).status, 403);
  assert.equal((await post('login', { username: 'owner', password: first })).status, 401);
  assert.equal((await post('login', { username: 'owner', password: next })).status, 200);
});
