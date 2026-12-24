import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as createPortProbe } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';
import { createRemotePanelIngress } from '../../src/modules/host/remote-panel-ingress.ts';
import { createRemotePanelSitesHandler } from '../../src/modules/host/remote-panel-sites.ts';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { createMutationQueue } from '../../src/modules/host/mutation-queue.ts';
import { requireRetirementUnpublished } from '../../src/modules/host/hosting-retirement-publication.ts';

test('verified Access and a separate PocketHost session are both required on loopback', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'pockethost-access-adapter-'));
  let fixtureFleet;
  let fixtureSite;
  t.after(async () => {
    if (fixtureFleet && fixtureSite) await fixtureFleet.stop(fixtureSite.id);
    rmSync(tmp, { recursive: true, force: true });
  });
  const auth = new PanelAuth(join(tmp, 'account'));
  const password = 'synthetic-access-adapter-fixture';
  await auth.initializeLocal('owner', password);
  assert.equal(auth.setLoginRequiredLocal(false), true);
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const clock = 1760000000000;
  const origin = 'https://panel.example.test';
  const issuer = 'https://panel-fixture.cloudflareaccess.com';
  const audience = 'a'.repeat(64);
  const email = 'owner@example.test';
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const claims = {
    iss: issuer,
    aud: [audience],
    type: 'app',
    sub: 'synthetic-owner',
    email,
    iat: clock / 1000 - 20,
    exp: clock / 1000 + 100,
  };
  const makeAssertion = (body) => {
    const input = encode({ alg: 'RS256', kid: 'fixture' }) + '.' + encode(body);
    return input + '.' + sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url');
  };
  let keyRequests = 0;
  let policyChecks = 0;
  let policyAllowed = true;
  const builtAdminDirectory = join(tmp, 'dist');
  mkdirSync(join(builtAdminDirectory, 'assets'), { recursive: true });
  const html =
    '<main id="root"></main><script type="module" src="/assets/index-a1b2c3d4.js"></script>';
  writeFileSync(join(builtAdminDirectory, 'index.html'), html);
  writeFileSync(join(builtAdminDirectory, 'assets/index-a1b2c3d4.js'), 'export {};');
  const probe = createPortProbe();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  fixtureFleet = new SiteFleetHost(join(tmp, 'managed-static'), port);
  fixtureSite = await fixtureFleet.create('Remote synthetic fixture');
  await fixtureFleet.deploy(fixtureSite.id, [
    { name: 'index.html', bytes: Buffer.from('<h1>Isolated A8 Static</h1>') },
  ]);
  let hasPublication = true;
  const siteHandler = createRemotePanelSitesHandler(fixtureFleet, createMutationQueue(), (id) =>
    requireRetirementUnpublished(id, () => hasPublication, null),
  );
  const options = {
    policyCurrent: async () => {
      policyChecks++;
      return policyAllowed;
    },
    origin,
    issuer,
    audience,
    accounts: [email],
    clock: () => clock,
    requestKeys: async (target) => {
      assert.equal(target, issuer + '/cdn-cgi/access/certs');
      keyRequests++;
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'fixture' }] });
    },
    builtAdminDirectory,
    handleScopedSites: siteHandler,
  };
  let boundary = createRemotePanelIngress(auth);
  const server = createServer(
    (req, res) => void boundary(req, res).catch(() => res.writeHead(500).end()),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const send = (
    path,
    { assertion, data, cookie, intent = 'panel-auth', method, document = false } = {},
  ) =>
    new Promise((resolve, reject) => {
      const payload = data === undefined ? undefined : JSON.stringify(data);
      const req = request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          path,
          method: method ?? (payload === undefined ? 'GET' : 'POST'),
          signal: AbortSignal.timeout(4000),
          headers: {
            Host: 'panel.example.test',
            ...(document ? { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' } : {}),
            ...(assertion ? { 'Cf-Access-Jwt-Assertion': assertion } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
            ...(payload === undefined && method !== 'POST'
              ? {}
              : { Origin: origin, 'X-PocketHost-Intent': intent }),
            ...(payload === undefined
              ? {}
              : {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(payload),
                }),
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.once('end', () =>
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks).toString('utf8'),
            }),
          );
          res.once('error', reject);
        },
      );
      req.once('error', reject);
      req.end(payload);
    });
  const assertion = makeAssertion(claims);
  assert.equal((await send('/', { assertion, document: true })).statusCode, 404);
  assert.equal(keyRequests, 0);
  boundary = createRemotePanelIngress(auth, options);
  assert.equal((await send('/', { document: true })).statusCode, 403);
  assert.equal(policyChecks, 0);
  policyAllowed = false;
  assert.equal((await send('/', { assertion, document: true })).statusCode, 403);
  assert.equal((await send('/api/v1/panel-auth/status', { assertion })).statusCode, 403);
  assert.equal(policyChecks, 2);
  policyAllowed = true;
  assert.equal((await send('/', { document: true })).statusCode, 403);
  assert.equal((await send('/', { assertion })).statusCode, 404);
  const landing = await send('/', { assertion, document: true });
  assert.equal(landing.statusCode, 200);
  assert.equal(landing.body, html);
  assert.equal(landing.headers['cache-control'], 'no-store');
  const page = await send('/sites', { assertion, document: true });
  assert.equal(page.statusCode, 200);
  assert.equal(page.body, html);
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.equal(page.headers['x-frame-options'], 'SAMEORIGIN');
  assert.equal(page.headers['content-security-policy'], "frame-ancestors 'self'");
  assert.equal((await send('/assets/index-a1b2c3d4.js', { assertion })).statusCode, 200);
  assert.equal((await send('/src/main.tsx', { assertion })).statusCode, 404);
  assert.equal((await send('/terminal/', { assertion })).statusCode, 404);
  const site = '/api/v1/sites';
  const login = '/api/v1/panel-auth/login';
  assert.equal((await send(site)).statusCode, 403);
  assert.equal(
    (await send(site, { assertion: makeAssertion({ ...claims, email: 'other@example.test' }) }))
      .statusCode,
    403,
  );
  const status = await send('/api/v1/panel-auth/status', { assertion });
  assert.deepEqual(JSON.parse(status.body), {
    state: 'configured',
    entry: 'remote',
    authenticated: false,
    localControl: false,
    loginRequired: true,
  });
  assert.equal((await send(site, { assertion })).statusCode, 401);
  assert.equal(fixtureFleet.inspect(fixtureSite.id).state, 'stopped');
  const loggedIn = await send(login, { assertion, data: { username: 'owner', password } });
  assert.equal(loggedIn.statusCode, 200);
  assert.deepEqual(JSON.parse(loggedIn.body), {
    state: 'configured',
    entry: 'remote',
    authenticated: true,
    localControl: false,
    loginRequired: true,
    username: 'owner',
  });
  assert.equal(loggedIn.headers['cache-control'], 'no-store');
  const cookie = loggedIn.headers['set-cookie'][0].split(';')[0];
  assert.equal((await send(site, { cookie })).statusCode, 403);
  const admitted = await send(site, { assertion, cookie });
  assert.equal(admitted.statusCode, 200);
  assert.deepEqual(
    JSON.parse(admitted.body).sites.map((item) => item.id),
    [fixtureSite.id],
  );
  const start = site + '/' + fixtureSite.id + '/start';
  assert.equal(
    (await send(start, { assertion, method: 'POST', intent: 'owned-sites' })).statusCode,
    401,
  );
  assert.equal((await send(start, { assertion, method: 'POST', cookie })).statusCode, 403);
  assert.equal(
    (await send(start, { assertion, data: {}, cookie, intent: 'owned-sites' })).statusCode,
    403,
  );
  const started = await send(start, { assertion, method: 'POST', cookie, intent: 'owned-sites' });
  assert.equal(started.statusCode, 200);
  assert.equal(JSON.parse(started.body).site.state, 'running');
  const served = await fetch('http://127.0.0.1:' + fixtureSite.port + '/');
  assert.equal(served.status, 200);
  assert.match(await served.text(), /Isolated A8 Static/);
  const stop = site + '/' + fixtureSite.id + '/stop';
  const stopInput = { assertion, method: 'POST', cookie, intent: 'owned-sites' };
  const protectedSite = await send(stop, stopInput);
  assert.equal(protectedSite.statusCode, 409);
  assert.equal(JSON.parse(protectedSite.body).error, 'active-publication');
  assert.equal(fixtureFleet.inspect(fixtureSite.id).state, 'running');
  hasPublication = false;
  const stopped = await send(stop, stopInput);
  assert.equal(stopped.statusCode, 200);
  assert.equal(fixtureFleet.inspect(fixtureSite.id).state, 'stopped');
  assert.equal(keyRequests, 1);
});
