import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createServer, request } from 'node:http';
import { createServer as createSocket } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { startSiteServer } from '../../src/modules/host/site-fleet-server.mjs';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { runScript } from '../../src/modules/host/node-runit-probes.ts';
import { readTraffic } from '../../src/modules/host/traffic-store.mjs';
import { readOwnedTraffic } from '../../src/modules/host/traffic-runtime.ts';
import '../../src/modules/host/traffic-node-preload.mjs';
import { ownedSiteFleetApi } from '../../apps/admin/plugins/site-fleet-api.ts';
import { nodeProjectApi } from '../../apps/admin/plugins/node-project-api.ts';

async function freePort() {
  const server = createSocket();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitFor(fn) {
  for (let i = 0; i < 200; i++) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      // A newly started isolated server or pending flush is not yet ready.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Isolated traffic fixture did not become ready');
}

async function api(plugin, fn) {
  let handler;
  plugin.configureServer({
    middlewares: {
      use(_route, callback) {
        handler = callback;
      },
    },
  });
  const server = createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port;
    // Match the existing hosting API fixtures: Fetch may rewrite Host to the
    // ephemeral port, which must be rejected by the production adapter.
    await fn(
      (route, options = {}) =>
        new Promise((resolve, reject) => {
          const req = request(
            {
              hostname: '127.0.0.1',
              port,
              path: route,
              method: options.method ?? 'GET',
              headers: { host: '127.0.0.1:8787', connection: 'close', ...options.headers },
            },
            (res) => {
              const chunks = [];
              res.on('data', (chunk) => chunks.push(chunk));
              res.once('error', reject);
              res.once('end', () => {
                try {
                  resolve({
                    status: res.statusCode,
                    body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
                  });
                } catch (error) {
                  reject(error);
                }
              });
            },
          );
          req.once('error', reject);
          req.setTimeout(5000, () => req.destroy(new Error('Traffic API fixture timeout')));
          req.end(options.body);
        }),
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('owned Static and Node traffic, real HTTP, separate histories and read-only project APIs', async () => {
  assert.equal(typeof startSiteServer, 'function');
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-traffic-hosting-'));
  const keys = [
    'HOME',
    'POCKETHOST_ENABLE_OWNED_SITE_DEV',
    'POCKETHOST_ENABLE_USER_SITES_DEV',
    'POCKETHOST_ENABLE_NODE_HOSTING_DEV',
  ];
  const before = keys.map((key) => process.env[key]);
  let fleet;
  let site;
  let child;
  try {
    process.env.HOME = tmp;
    for (const key of keys.slice(1)) process.env[key] = '1';
    mkdirSync(path.join(tmp, 'Projects'));
    const state = path.join(tmp, '.local', 'state', 'pockethost');
    mkdirSync(state, { recursive: true, mode: 0o700 });
    const root = path.join(state, 'traffic-v1');
    fleet = new SiteFleetHost(undefined, await freePort());
    site = await fleet.create('Traffic Static');
    await fleet.deploy(site.id, [{ name: 'index.html', bytes: Buffer.from('hello') }]);
    await fleet.start(site.id);
    const staticUrl = 'http://127.0.0.1:' + site.port;
    const success = await fetch(staticUrl + '/?private=secret');
    assert.equal(await success.text(), 'hello');
    assert.equal((await fetch(staticUrl + '/missing')).status, 404);
    assert.equal((await fetch(staticUrl + '/', { method: 'HEAD' })).status, 200);
    const project = new NodeProjectHost().create('Traffic Node');
    const port = await freePort();
    const folder = path.join(
      tmp,
      'PocketHost-NodeProjects',
      project.id,
      'releases',
      'r-' + 'a'.repeat(32),
    );
    mkdirSync(folder);
    const source = path.join(folder, 'server.mjs');
    writeFileSync(
      source,
      "import http from 'node:http'; http.createServer((req,res)=>{res.writeHead(req.url.startsWith('/bad')?503:200);res.end('node');}).listen(Number(process.env.PORT),'127.0.0.1',()=>console.log('READY'));",
    );
    const script = runScript(folder, 19301, 'e'.repeat(48));
    assert.match(script, /--import/);
    assert.match(script, /POCKETHOST_TRAFFIC_ID=/);
    const preload = fileURLToPath(
      new URL('../../src/modules/host/traffic-node-preload.mjs', import.meta.url),
    );
    child = spawn(process.execPath, ['--import', preload, source], {
      cwd: folder,
      env: {
        ...process.env,
        PORT: String(port),
        POCKETHOST_TRAFFIC_ID: project.id,
        POCKETHOST_TRAFFIC_ROOT: root,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitFor(() => child.stdout.read()?.toString().includes('READY'));
    const nodeUrl = 'http://127.0.0.1:' + port;
    assert.equal(await (await fetch(nodeUrl + '/hello?token=secret')).text(), 'node');
    assert.equal((await fetch(nodeUrl + '/bad')).status, 503);
    await (await fetch(nodeUrl + '/__pockethost/ready')).text();
    const data = await waitFor(() => {
      const a = readTraffic(root, site.id);
      const b = readTraffic(root, project.id);
      return a.state === 'available' &&
        a.summary.statuses.some(([code]) => code === 404) &&
        b.state === 'available' &&
        b.summary.requests === 2
        ? { a, b }
        : null;
    });
    assert.equal(data.b.summary.bytes, 8);
    assert.equal(data.b.summary.latency.samples, 2);
    assert.ok(data.b.summary.latency.maxMs >= data.b.summary.latency.meanMs);
    assert.deepEqual(data.b.summary.statuses, [
      [200, 1],
      [503, 1],
    ]);
    assert.deepEqual(data.b.summary.topPaths, [
      ['/bad', 1],
      ['/hello', 1],
    ]);
    assert.ok(!JSON.stringify(data).includes('secret'));
    assert.equal(readOwnedTraffic(project.id, '?range=7d', data.b.session).current, true);
    assert.throws(() => readOwnedTraffic(project.id, '?range=bad', null), /range/);
    await api(
      ownedSiteFleetApi(() => fleet),
      async (call) => {
        const result = await call('/' + site.id + '/traffic?range=7d');
        assert.equal(result.status, 200);
        assert.equal(result.body.projectId, site.id);
        assert.equal(result.body.current, true);
        assert.equal(result.body.summary.range, '7d');
        assert.equal(result.body.summary.latency.samples, result.body.summary.requests);
        assert.equal((await call('/' + project.id + '/traffic')).status, 404);
        assert.equal(
          (
            await call('/' + site.id + '/traffic', {
              headers: { origin: 'https://foreign.invalid' },
            })
          ).status,
          403,
        );
        assert.equal((await call('/' + site.id + '/traffic', { method: 'POST' })).status, 404);
      },
    );
    await api(nodeProjectApi(), async (call) => {
      const result = await call('/' + project.id + '/traffic');
      assert.equal(result.status, 200);
      assert.equal(result.body.projectId, project.id);
      // A fixture launched without runit must never be presented as an attested live process.
      assert.equal(result.body.current, false);
      assert.equal(result.body.summary.rps, null);
      assert.equal(result.body.summary.requests, 2);
      assert.equal(result.body.summary.latency.samples, 2);
      assert.equal((await call('/node-' + 'f'.repeat(32) + '/traffic')).status, 409);
      const recovery = '/' + project.id + '/recovery-settings';
      assert.equal(
        (await call(recovery, { headers: { origin: 'https://foreign.invalid' } })).status,
        403,
      );
      assert.equal(
        (await call(recovery, { method: 'POST', headers: { origin: 'https://foreign.invalid' } }))
          .status,
        403,
      );
    });
    const stopped = await fleet.stop(site.id);
    await fleet.remove(site.id, {
      activeRelease: stopped.activeRelease,
      releases: stopped.releases,
    });
    assert.equal(readTraffic(root, site.id).state, 'missing');
    assert.equal(readTraffic(root, project.id).summary.requests, 2);
    site = undefined;
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
    if (site && fleet) await fleet.stop(site.id).catch(() => {});
    for (let i = 0; i < keys.length; i++) {
      if (before[i] === undefined) delete process.env[keys[i]];
      else process.env[keys[i]] = before[i];
    }
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('protected native Node artifact HTTP stages exact bytes and rejects unauthorized or invalid replacements', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-artifact-http-'));
  const keys = [
    'HOME',
    'POCKETHOST_ENABLE_OWNED_SITE_DEV',
    'POCKETHOST_ENABLE_NODE_HOSTING_DEV',
    'POCKETHOST_ENABLE_NODE_RUNTIME_DEV',
    'POCKETHOST_NODE_ACCESS_MODE',
    'POCKETHOST_NODE_OWNER_TOKEN',
  ];
  const before = keys.map((key) => process.env[key]);
  try {
    process.env.HOME = tmp;
    process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV = '1';
    process.env.POCKETHOST_ENABLE_NODE_HOSTING_DEV = '1';
    process.env.POCKETHOST_ENABLE_NODE_RUNTIME_DEV = '0';
    process.env.POCKETHOST_NODE_ACCESS_MODE = 'protected';
    const token = 'synthetic-owner-for-http-artifact-fixture-123456';
    process.env.POCKETHOST_NODE_OWNER_TOKEN = token;
    mkdirSync(path.join(tmp, 'Projects'));
    const host = new NodeProjectHost();
    const { id } = host.create('Native artifact HTTP fixture');
    const pkg = {
      name: 'local-http',
      version: '1.0.0',
      private: true,
      scripts: { start: 'node server.mjs' },
    };
    const lock = {
      name: pkg.name,
      version: pkg.version,
      lockfileVersion: 3,
      packages: { '': { name: pkg.name, version: pkg.version } },
    };
    const previous = host.stage(
      id,
      { packageJson: pkg, packageLock: lock, serverSource: 'console.log("prior")' },
      null,
      0,
    ).project.candidateRelease;
    const records = new Map([
      ['package.json', Buffer.from(JSON.stringify(pkg, null, 2))],
      ['package-lock.json', Buffer.from(JSON.stringify(lock, null, 2))],
      ['server.mjs', Buffer.from('console.log("inert HTTP fixture")')],
      ...Array.from({ length: 60 }, (_, i) => [
        'src/local/module-' + i + '.js',
        Buffer.from('/*' + 'x'.repeat(24 * 1024) + '*/'),
      ]),
    ]);
    const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
    const manifest = [...records].map(([relative, bytes]) => ({
      relative,
      bytes: bytes.length,
      sha256: sha(bytes),
    }));
    const encoded = Buffer.from(JSON.stringify(manifest));
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(encoded.length);
    const frame = Buffer.concat([prefix, encoded, ...records.values()]);
    assert(frame.length > 1100 * 1024);
    const route = '/' + id + '/stage-artifact';
    const owner = {
      origin: 'http://127.0.0.1:8787',
      'x-pockethost-node-owner': token,
      'x-pockethost-intent': 'owned-node-project',
    };
    const headers = {
      ...owner,
      'content-type': 'application/vnd.pockethost.source-artifact.v1',
      'x-pockethost-source-candidate': previous,
      'x-pockethost-source-revision': '1',
    };
    await api(nodeProjectApi(), async (call) => {
      const post = (body, overrides = {}) =>
        call(route, {
          method: 'POST',
          body,
          headers: { ...headers, 'content-length': String(body.length), ...overrides },
        });
      // Tiny requests witness rejection before the body is admitted.
      for (const bad of [
        { origin: 'https://foreign.invalid' },
        { 'x-pockethost-node-owner': '' },
        { 'x-pockethost-intent': '' },
      ]) {
        assert.equal((await post(Buffer.from('invalid'), bad)).status, 403);
        assert.equal(host.inspect(id).candidateRelease, previous);
      }
      for (const [body, bad] of [
        [Buffer.from('invalid'), { 'content-encoding': 'gzip' }],
        [frame.subarray(0, -1), {}],
        [Buffer.concat([frame, Buffer.from('x')]), {}],
      ]) {
        const denied = await post(body, bad);
        assert(denied.status >= 400 && denied.status < 500, JSON.stringify(denied));
        assert.equal(host.inspect(id).candidateRelease, previous);
      }
      const accepted = await post(frame);
      assert.equal(accepted.status, 200, JSON.stringify(accepted));
      const release = accepted.body.project.candidateRelease;
      assert.notEqual(release, previous);
      assert.equal(host.inspect(id).candidateRelease, release);
      assert.equal(host.inspect(id).activeRelease, null);
      const actual = host.release(id, release);
      for (const [relative, bytes] of records)
        assert.equal(sha(readFileSync(path.join(actual.folder, relative))), sha(bytes));
      assert.equal(host.release(id, previous).source.server, 'console.log("prior")');
      const readback = await call('/' + id + '/source', { headers: owner });
      assert.equal(readback.status, 200);
      assert.equal(readback.body.source.kind, 'artifact');
      assert.equal(readback.body.source.release, release);
      assert.equal(readback.body.source.revision, 2);
      assert.deepEqual(
        readback.body.source.files
          .map(({ relative, bytes, sha256 }) => ({ relative, bytes, sha256 }))
          .sort((a, b) => a.relative.localeCompare(b.relative)),
        manifest.slice().sort((a, b) => a.relative.localeCompare(b.relative)),
      );
      assert.equal((await call('/' + id + '/source')).status, 403);
      const stale = await post(frame);
      assert(stale.status >= 400 && stale.status < 500, JSON.stringify(stale));
      assert.equal(host.inspect(id).candidateRelease, release);
      assert.equal(host.inspect(id).activeRelease, null);
    });
  } finally {
    for (let i = 0; i < keys.length; i++) {
      if (before[i] === undefined) delete process.env[keys[i]];
      else process.env[keys[i]] = before[i];
    }
    rmSync(tmp, { recursive: true, force: true });
  }
});
