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
import { NodeProjectDataSnapshots } from '../../src/modules/host/node-project-data-snapshot.ts';
import { nodeProjectApi } from '../../apps/admin/plugins/node-project-api.ts';

async function withApi(fn) {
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
          req.setTimeout(6000, () => req.destroy(new Error('Data restore fixture timeout')));
          req.end(payload);
        }),
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Node data restore API requires exact owner approval and restores only detached staging', async () => {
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
      assert.equal((await call(route, approved, headers)).status, 409);
      assert.equal(existsSync(restores), false);
    });
    process.env.POCKETHOST_ENABLE_NODE_BACKUPS_DEV = '1';
    await withApi(async (call) => {
      const index = await call(indexRoute, {}, headers, 'GET');
      assert.equal(index.status, 200);
      assert.equal(index.body.snapshotRestoreEnabled, true);
      assert.equal(index.body.snapshotCreationEnabled, false);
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
    });
  } finally {
    keys.forEach((key, i) =>
      previous[i] === undefined ? delete process.env[key] : (process.env[key] = previous[i]),
    );
    rmSync(home, { recursive: true, force: true });
  }
});
