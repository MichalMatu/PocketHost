import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, request } from 'node:http';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';
import { RUNTIME_MARKER } from '../../src/modules/host/node-runit-records.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';
import { NodeProjectDataSnapshots } from '../../src/modules/host/node-project-data-snapshot.ts';
import { nodeProjectApi } from '../../apps/admin/plugins/node-project-api.ts';
import { TermuxFileRoots } from '../../src/modules/host/termux-file-roots.ts';

async function withApi(fn, timeout = 6000) {
  let handler;
  nodeProjectApi().configureServer({
    middlewares: {
      use(_route, callback) {
        handler = callback;
      },
    },
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await fn(
      (route, body, headers = {}, method = 'POST') =>
        new Promise((resolve, reject) => {
          const payload = JSON.stringify(body);
          const req = request(
            {
              hostname: '127.0.0.1',
              port: server.address().port,
              path: route,
              method,
              headers: {
                host: '127.0.0.1:8787',
                connection: 'close',
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(payload),
                ...headers,
              },
            },
            (res) => {
              const chunks = [];
              res.on('data', (chunk) => chunks.push(chunk));
              res.once('end', () => {
                try {
                  resolve({
                    status: res.statusCode,
                    body: JSON.parse(Buffer.concat(chunks).toString()),
                  });
                } catch (error) {
                  reject(error);
                }
              });
            },
          );
          req.on('error', reject);
          req.setTimeout(timeout, () => req.destroy(new Error('Data restore fixture timeout')));
          req.end(payload);
        }),
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Node data API requires approval for checked capture and detached restore', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-data-restore-api-'));
  const keys = [
    'HOME',
    'POCKETHOST_ENABLE_OWNED_SITE_DEV',
    'POCKETHOST_ENABLE_NODE_HOSTING_DEV',
    'POCKETHOST_ENABLE_NODE_BACKUPS_DEV',
    'POCKETHOST_NODE_ACCESS_MODE',
    'POCKETHOST_NODE_OWNER_TOKEN',
  ];
  const previous = keys.map((key) => process.env[key]);
  const token = 'a'.repeat(48);
  try {
    process.env.HOME = home;
    process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV = '1';
    process.env.POCKETHOST_ENABLE_NODE_HOSTING_DEV = '1';
    process.env.POCKETHOST_ENABLE_NODE_BACKUPS_DEV = '0';
    process.env.POCKETHOST_NODE_ACCESS_MODE = 'protected';
    process.env.POCKETHOST_NODE_OWNER_TOKEN = token;
    const host = new NodeProjectHost();
    const project = host.create('Data restore fixture');
    const neighbor = host.create('Neighbor fixture');
    const state = path.join(home, '.local', 'state', 'pockethost');
    const live = path.join(state, 'node-project-data', project.id);
    const archive = path.join(state, 'node-project-data-snapshots');
    mkdirSync(path.join(live, 'uploads'), { recursive: true, mode: 0o700 });
    const data = path.join(live, 'uploads', 'sample.bin');
    writeFileSync(data, 'snapshot fixture', { mode: 0o600 });
    const snapshot = new NodeProjectDataSnapshots().create(project.id, true, () => true).snapshot;
    writeFileSync(data, 'new live bytes', { mode: 0o600 });
    const route = '/' + project.id + '/data-snapshots/' + snapshot + '/restore';
    const headers = {
      origin: 'http://127.0.0.1:8787',
      'x-pockethost-intent': 'owned-node-project',
      'x-pockethost-node-owner': token,
    };
    const approved = { approved: true };
    const restores = path.join(archive, 'restores');
    const indexRoute = '/' + project.id + '/data-snapshots';
    await withApi(async (call) => {
      const index = await call(indexRoute, {}, headers, 'GET');
      assert.equal(index.status, 200);
      assert.equal(index.body.snapshotRestoreEnabled, false);
      assert.equal((await call('/backup/migration', {}, {}, 'GET')).status, 403);
      const migration = await call('/backup/migration', {}, headers, 'GET');
      assert.deepEqual(migration.body, { archives: [], enabled: false });
      assert.equal((await call('/backup/migration-export', approved, headers)).status, 409);
      assert.equal((await call('/backup/migration-restore', approved, headers)).status, 409);
      assert.equal(index.body.snapshotCreationEnabled, false);
      assert.equal((await call(indexRoute, approved, headers)).status, 409);
      assert.equal((await call(route, approved, headers)).status, 409);
      assert.equal(existsSync(restores), false);
    });
    process.env.POCKETHOST_ENABLE_NODE_BACKUPS_DEV = '1';
    await withApi(async (call) => {
      const index = await call(indexRoute, {}, headers, 'GET');
      assert.equal(index.status, 200);
      assert.equal(index.body.snapshotRestoreEnabled, true);
      const migration = await call('/backup/migration', {}, headers, 'GET');
      assert.deepEqual(migration.body, { archives: [], enabled: true });
      const exportInput = {
        approved: true,
        projectId: project.id,
        release: 'r-' + 'a'.repeat(32),
        snapshot,
      };
      assert.equal((await call('/backup/migration-export', exportInput)).status, 403);
      assert.equal(
        (await call('/backup/migration-export', { ...exportInput, target: live }, headers)).status,
        400,
      );
      assert.equal((await call('/backup/migration-export', exportInput, headers)).status, 409);
      const invalid = { approved: true, name: '../password' };
      assert.equal((await call('/backup/migration-restore', invalid, headers)).status, 400);
      const name = 'node-migration-' + 'a'.repeat(36) + '-' + 'b'.repeat(64) + '.tar';
      assert.equal(
        (await call('/backup/migration-restore', { approved: true, name }, headers)).status,
        409,
      );
      assert.equal(existsSync(path.join(state, 'node-migration-restores')), false);
      assert.equal(index.body.snapshotCreationEnabled, true);
      assert.equal((await call(indexRoute, approved)).status, 403);
      assert.equal((await call(indexRoute, { approved: false }, headers)).status, 400);
      assert.equal((await call(indexRoute, approved, headers)).status, 409);
      assert.equal((await call(route, approved)).status, 403);
      assert.equal((await call(route, approved, headers, 'GET')).status, 404);
      assert.equal((await call(route, { approved: false }, headers)).status, 400);
      assert.equal((await call(route, { ...approved, target: live }, headers)).status, 400);
      assert.equal(
        (await call(route.replace(project.id, neighbor.id), approved, headers)).status,
        409,
      );
      assert.equal(existsSync(restores), false);
      const result = await call(route, approved, headers);
      assert.equal(result.status, 200);
      assert.match(result.body.stagingId, /^restore-[a-f0-9]{32}$/);
      assert.deepEqual(result.body, {
        restoredToStaging: true,
        projectId: project.id,
        snapshot,
        stagingId: result.body.stagingId,
        files: 1,
      });
      const restored = path.join(
        restores,
        result.body.stagingId,
        project.id,
        'uploads',
        'sample.bin',
      );
      assert.equal(readFileSync(restored, 'utf8'), 'snapshot fixture');
      assert.equal(readFileSync(data, 'utf8'), 'new live bytes');
      const stored = path.join(archive, snapshot, 'data', project.id, 'uploads', 'sample.bin');
      writeFileSync(stored, 'corrupted fixture');
      assert.equal((await call(route, approved, headers)).status, 409);
      assert.deepEqual(readdirSync(restores), [result.body.stagingId]);
      assert.equal(readFileSync(data, 'utf8'), 'new live bytes');
      // Only runtime observation is mocked, never a real runit unit.
      const root = path.join(home, 'PocketHost-NodeProjects');
      const marker = path.join(root, project.id, RUNTIME_MARKER);
      writeFileSync(
        marker,
        JSON.stringify({
          schema: 1,
          owner: 'pockethost-node-runit',
          projectId: project.id,
          unit: nodeHostingUnitName(project.id),
          port: 19300,
          desired: 'stopped',
          activeRelease: 'r-' + 'a'.repeat(32),
          lastGoodRelease: 'r-' + 'a'.repeat(32),
          process: null,
          readinessNonce: 'b'.repeat(48),
          history: [],
        }),
        { mode: 0o600 },
      );
      const observation = t.mock.method(NodeRunitHost.prototype, 'status', () => ({
        state: 'stopped',
        desired: 'stopped',
        port: 19300,
      }));
      try {
        const created = await call(indexRoute, approved, headers);
        assert.equal(created.status, 200);
        assert.equal(created.body.snapshotCreated, true);
        assert.equal(created.body.projectId, project.id);
        assert.equal(created.body.files, 1);
        assert.notEqual(created.body.snapshot, snapshot);
        const snapshots = new NodeProjectDataSnapshots();
        const verified = snapshots.verifySnapshot(project.id, created.body.snapshot);
        assert.equal(verified.integrity, 'verified');
        assert.equal(readFileSync(data, 'utf8'), 'new live bytes');
        assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
      } finally {
        observation.mock.restore();
      }
    });
  } finally {
    keys.forEach((key, i) =>
      previous[i] === undefined ? delete process.env[key] : (process.env[key] = previous[i]),
    );
    rmSync(home, { recursive: true, force: true });
  }
});

test('owner migration API exports and restores a synthetic project in isolation', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-migration-api-'));
  const config = {
    HOME: home,
    POCKETHOST_ENABLE_OWNED_SITE_DEV: '1',
    POCKETHOST_ENABLE_NODE_HOSTING_DEV: '1',
    POCKETHOST_ENABLE_NODE_BACKUPS_DEV: '1',
    POCKETHOST_NODE_ACCESS_MODE: 'protected',
    POCKETHOST_NODE_OWNER_TOKEN: 'c'.repeat(48),
  };
  const keys = Object.keys(config);
  const previous = keys.map((key) => process.env[key]);
  try {
    Object.assign(process.env, config);
    const host = new NodeProjectHost();
    const project = host.create('Migration API fixture');
    const release = host.stage(project.id, {
      packageJson: {
        name: 'migration-api',
        version: '1.0.0',
        scripts: { start: 'node server.mjs' },
      },
      packageLock: {
        name: 'migration-api',
        version: '1.0.0',
        lockfileVersion: 3,
        packages: { '': { name: 'migration-api', version: '1.0.0' } },
      },
      serverSource: 'export const fixture = 42;',
    }).project.candidateRelease;
    const base = path.join(home, '.local', 'state', 'pockethost');
    const state = path.join(base, 'node-restic');
    mkdirSync(state, { recursive: true, mode: 0o700 });
    writeFileSync(path.join(state, 'password'), 'synthetic-only-recovery-key-0123456789', {
      mode: 0o600,
    });
    const data = path.join(base, 'node-project-data', project.id, 'uploads');
    mkdirSync(data, { recursive: true, mode: 0o700 });
    writeFileSync(path.join(data, 'sample.txt'), 'fixture bytes', { mode: 0o600 });
    const snapshot = new NodeProjectDataSnapshots().createChecked(project.id, true, () => true);
    const headers = {
      origin: 'http://127.0.0.1:8787',
      'x-pockethost-intent': 'owned-node-project',
      'x-pockethost-node-owner': config.POCKETHOST_NODE_OWNER_TOKEN,
    };
    const roundTrip = async (call) => {
      const result = await call(
        '/backup/migration-export',
        { approved: true, projectId: project.id, release, snapshot: snapshot.snapshot },
        headers,
      );
      assert.equal(result.status, 200);
      assert.equal(result.body.migrationExported, true);
      const { name, bytes } = result.body;
      const inventory = await call('/backup/migration', {}, headers, 'GET');
      assert.deepEqual(inventory.body, { archives: [{ name, bytes }], enabled: true });
      const files = new TermuxFileRoots({ home, prefix: home, shared: home });
      const download = files.openBackupArchive('PocketHost-Backups/' + name);
      assert.equal(download.bytes, bytes);
      let received = 0;
      for await (const chunk of download.stream) received += chunk.length;
      assert.equal(received, bytes);
      const restored = await call('/backup/migration-restore', { approved: true, name }, headers);
      assert.equal(restored.status, 200);
      assert.equal(restored.body.status, 'staged-not-active');
      assert.equal(restored.body.runtime, 'not-provisioned');
      assert.equal(Object.hasOwn(restored.body, 'restoredTo'), false);
      assert.notEqual(restored.body.projectId, project.id);
      const job = path.join(base, 'node-migration-restores', restored.body.stagingId);
      assert.equal(
        readFileSync(path.join(job, 'data', restored.body.projectId, 'uploads/sample.txt'), 'utf8'),
        'fixture bytes',
      );
      assert.deepEqual(
        host.list().map((entry) => entry.id),
        [project.id],
      );
      assert.equal(readFileSync(path.join(data, 'sample.txt'), 'utf8'), 'fixture bytes');
    };
    await withApi(roundTrip, 120000);
  } finally {
    keys.forEach((key, i) =>
      previous[i] === undefined ? delete process.env[key] : (process.env[key] = previous[i]),
    );
    rmSync(home, { recursive: true, force: true });
  }
});
