import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';
import { startRemotePanelLoopback } from '../../src/modules/host/remote-panel-loopback.ts';

test('remote listener is opt-in, binds loopback and closes only its own server', async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-loopback-owned-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const auth = new PanelAuth(join(temp, 'account'));
  assert.equal(await startRemotePanelLoopback(auth), null);
  const opts = {
    origin: 'https://panel.example.test',
    issuer: 'https://panel-fixture.cloudflareaccess.com',
    audience: 'a'.repeat(64),
    accounts: ['owner@example.test'],
    builtAdminDirectory: temp,
    requestKeys: async () => assert.fail('missing identity must not request keys'),
    handleScopedSites: () => assert.fail('unverified request must not reach Static'),
  };
  await assert.rejects(
    startRemotePanelLoopback(auth, { ...opts, origin: 'http://panel.example.test' }),
  );
  await assert.rejects(startRemotePanelLoopback(auth, { ...opts, port: 18878 }), /dedicated port/);
  const first = await startRemotePanelLoopback(auth, opts);
  assert.match(first.origin, /^http:\/\/127\.0\.0\.1:[1-9]\d+$/);
  const second = await startRemotePanelLoopback(auth, opts);
  assert.notEqual(first.origin, second.origin);
  t.after(async () => {
    await first.close();
    await second.close();
  });
  const ask = (origin, document = true) =>
    new Promise((resolve, reject) => {
      const req = request(
        origin + '/sites',
        {
          headers: {
            Host: 'panel.example.test',
            ...(document ? { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' } : {}),
          },
          signal: AbortSignal.timeout(3000),
          agent: false,
        },
        (res) => {
          res.resume();
          res.once('end', () => resolve(res.statusCode));
        },
      );
      req.once('error', reject);
      req.end();
    });
  assert.equal(await ask(first.origin, false), 404);
  assert.equal(await ask(first.origin), 403);
  await Promise.all([first.close(), first.close()]);
  await assert.rejects(ask(first.origin));
  assert.equal(await ask(second.origin), 403);
});
