import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { nodeProjectApi } from '../../apps/admin/plugins/node-project-api.ts';
import { ownedSiteFleetApi } from '../../apps/admin/plugins/site-fleet-api.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { QuickTunnelRegistry } from '../../src/modules/host/quick-tunnel-session.mjs';

async function withReadApi(plugin, run) {
  let handler;
  plugin.configureServer({
    middlewares: {
      use(_prefix, fn) {
        handler = fn;
      },
    },
  });
  const server = createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      res.statusCode = 500;
      res.end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const read = (route) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          path: route,
          method: 'GET',
          headers: { host: '127.0.0.1:8787', connection: 'close' },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.once('error', reject);
          res.once('end', () => {
            try {
              const data = JSON.parse(Buffer.concat(chunks).toString());
              resolve({ status: res.statusCode, data });
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      req.once('error', reject);
      req.setTimeout(5000, () => req.destroy(new Error('Read parity fixture timeout')));
      req.end();
    });
  try {
    await run(read);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function tree(root) {
  const result = {};
  function visit(folder, prefix) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const relative = prefix + entry.name;
      const filename = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        result[relative + '/'] = 'directory';
        visit(filename, relative + '/');
      } else {
        assert.equal(entry.isFile(), true);
        result[relative] = createHash('sha256').update(readFileSync(filename)).digest('hex');
      }
    }
  }
  visit(root, '');
  return result;
}

function source(version, label) {
  return {
    packageJson: {
      name: 'read-parity',
      version,
      scripts: { start: 'node server.mjs' },
      pockethostRuntime: { environment: { APP_LABEL: label }, persistentData: true },
    },
    packageLock: {
      name: 'read-parity',
      version,
      lockfileVersion: 3,
      packages: { '': { name: 'read-parity', version } },
    },
    serverSource: 'console.log(' + JSON.stringify(label) + ')',
  };
}

test('Node and Static read contracts preserve owned project boundaries', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-read-parity-'));
  const flags = {
    HOME: home,
    POCKETHOST_ENABLE_OWNED_SITE_DEV: '1',
    POCKETHOST_ENABLE_USER_SITES_DEV: '1',
    POCKETHOST_ENABLE_NODE_HOSTING_DEV: '1',
    POCKETHOST_ENABLE_NODE_RUNTIME_DEV: '0',
    POCKETHOST_ENABLE_NODE_PUBLIC_DEV: '0',
    POCKETHOST_ENABLE_NODE_BACKUPS_DEV: '0',
    POCKETHOST_ENABLE_NODE_DEPENDENCIES_DEV: '0',
    POCKETHOST_ENABLE_NODE_BUILD_DEV: '0',
    POCKETHOST_NODE_ACCESS_MODE: 'trusted-lan',
    POCKETHOST_NODE_OWNER_TOKEN: '',
  };
  const old = Object.fromEntries(Object.keys(flags).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(home, { recursive: true, force: true });
  });
  Object.assign(process.env, flags);
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  mkdirSync(serviceRoot, { mode: 0o700 });
  mkdirSync(logRoot, { mode: 0o700 });
  const nodes = new NodeProjectHost();
  const a = nodes.create('Node A');
  const b = nodes.create('Node B');
  const first = nodes.stage(a.id, source('1.0.0', 'old')).project;
  const second = nodes.stage(a.id, source('1.0.1', 'current')).project;
  const other = nodes.stage(b.id, source('1.0.0', 'other')).project;
  const dataRoot = path.join(home, '.local', 'state', 'pockethost', 'node-project-data');
  const upload = path.join(dataRoot, a.id, 'uploads');
  mkdirSync(upload, { recursive: true, mode: 0o700 });
  writeFileSync(path.join(upload, 'fixture.txt'), 'abc', { mode: 0o600 });

  // No application or publication process is launched in this fixture.
  const staticRoot = path.join(home, 'static');
  const fleet = new SiteFleetHost(staticRoot, 35000);
  const site = await fleet.create('Static fixture');
  const s1 = await fleet.deploy(site.id, [{ name: 'index.html', bytes: Buffer.from('old page') }]);
  const s2 = await fleet.deploy(site.id, [{ name: 'index.html', bytes: Buffer.from('new page') }]);
  writeFileSync(path.join(staticRoot, site.id, 'activity.log'), 'static fixture log\n');
  const neverStart = () => assert.fail('Read endpoint must not create a publication session');
  const nodePublication = new QuickTunnelRegistry({ kind: 'node', createSession: neverStart });
  const staticPublication = new QuickTunnelRegistry({ createSession: neverStart });
  const before = tree(home);

  await withReadApi(
    nodeProjectApi({ serviceRoot, logRoot, publications: nodePublication }),
    async (read) => {
      const expected = { nodeVersion: 'v26.0.0', npmVersion: '11.0.0' };
      const syncProbe = t.mock.method(NodeRunitHost.prototype, 'toolVersions', () => {
        assert.fail('Read endpoint must not block on synchronous tool probes');
      });
      const asyncProbe = t.mock.method(NodeRunitHost.prototype, 'readToolVersions', async () => {
        return expected;
      });
      try {
        assert.deepEqual(await read('/toolchain'), {
          status: 200,
          data: { toolchain: expected },
        });
        assert.equal(asyncProbe.mock.callCount(), 1);
        assert.equal(syncProbe.mock.callCount(), 0);
      } finally {
        syncProbe.mock.restore();
        asyncProbe.mock.restore();
      }

      async function owned(id, endpoint) {
        const response = await read('/' + id + '/' + endpoint);
        assert.equal(response.status, 200);
        return response.data;
      }
      const { releases } = await owned(a.id, 'releases');
      assert.equal(releases.length, 2);
      assert.equal(releases.find((r) => r.id === first.candidateRelease).previousCandidate, true);
      assert.equal(releases.find((r) => r.id === second.candidateRelease).candidate, true);
      assert.ok(releases.every((r) => !r.active && r.sourceIntegrity === 'verified'));
      const otherReleases = (await owned(b.id, 'releases')).releases;
      assert.deepEqual(
        otherReleases.map((r) => r.id),
        [other.candidateRelease],
      );
      for (const [project, staged, label] of [
        [a, second, 'current'],
        [b, other, 'other'],
      ]) {
        const { source: candidate } = await owned(project.id, 'source');
        assert.equal(candidate.release, staged.candidateRelease);
        assert.equal(JSON.parse(candidate.manifest).pockethostRuntime.environment.APP_LABEL, label);
        const { runtime, executionEnabled } = await owned(project.id, 'runtime');
        assert.equal(runtime.state, 'not-provisioned');
        assert.equal(runtime.activeRelease, null);
        assert.equal(runtime.lanPort, null);
        assert.equal(executionEnabled, false);
        assert.deepEqual((await owned(project.id, 'logs')).logs, { lines: [] });
        const snapshots = await owned(project.id, 'data-snapshots');
        assert.deepEqual(snapshots.snapshots, []);
        assert.equal(snapshots.snapshotCreationEnabled, false);
        assert.equal(snapshots.snapshotRestoreEnabled, false);
        const { publication, enabled } = await owned(project.id, 'publication');
        assert.deepEqual(publication, {
          siteId: project.id,
          state: 'stopped',
          url: null,
          reason: null,
        });
        assert.equal(enabled, false);
      }
      const configured = await owned(a.id, 'data-scope');
      assert.equal(configured.data.projectId, a.id);
      assert.equal(configured.data.state, 'owned-private');
      assert.equal(configured.data.totalBytes, 3);
      assert.equal(configured.recovery.snapshotEnabled, false);
      const unconfigured = await owned(b.id, 'data-scope');
      assert.equal(unconfigured.data.projectId, b.id);
      assert.equal(unconfigured.data.state, 'not-configured');
      assert.equal(unconfigured.data.totalBytes, 0);
      assert.equal(unconfigured.recovery.snapshotEnabled, false);
      assert.equal((await read('/' + site.id + '/releases')).status, 404);
    },
  );

  await withReadApi(
    ownedSiteFleetApi(
      () => fleet,
      () => assert.fail('Unexpected write event'),
      () => staticPublication,
    ),
    async (read) => {
      const base = '/' + site.id;
      const { status, data } = await read(base + '/releases');
      assert.equal(status, 200);
      assert.equal(data.releases.length, 2);
      assert.equal(data.releases.find((r) => r.id === s1.activeRelease).rollbackTarget, true);
      assert.equal(data.releases.find((r) => r.id === s2.activeRelease).active, true);
      assert.deepEqual((await read(base + '/html')).data, {
        release: s2.activeRelease,
        html: 'new page',
      });
      assert.deepEqual((await read(base + '/logs')).data.logs, ['static fixture log']);
      assert.deepEqual((await read(base + '/publication')).data.publication, {
        siteId: site.id,
        state: 'stopped',
        url: null,
        reason: null,
      });
      assert.equal((await read('/' + a.id + '/releases')).status, 404);
    },
  );
  assert.deepEqual(nodePublication.statuses(), []);
  assert.deepEqual(staticPublication.statuses(), []);
  assert.deepEqual(tree(home), before);
});
