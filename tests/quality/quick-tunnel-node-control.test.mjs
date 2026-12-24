import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { startPublicationWorker } from '../../src/modules/host/quick-tunnel-worker.mjs';
import {
  QuickTunnelRegistry,
  QuickTunnelSession,
  DetachedQuickTunnelRegistry,
} from '../../src/modules/host/quick-tunnel-session.mjs';

const nodeId = 'node-' + 'a'.repeat(32);
const siteId = 'site-' + 'a'.repeat(32);

async function fixture(t, kind) {
  const marker = randomUUID();
  const control = { socketPath: '\0pockethost-test-' + marker, secret: marker };
  const children = [];
  const registry = new QuickTunnelRegistry({
    kind,
    createSession: () =>
      new QuickTunnelSession({
        kind,
        resolveSite: () => ({ port: 19080, path: '/' }),
        resolveOwnedNode: (projectId) => ({ projectId, port: 19300 }),
        resolveOwnedPython: (projectId) => ({ projectId, port: 19400 }),
        openOrigin: async () => ({
          address: () => ({ address: '127.0.0.1', port: 32123 }),
          close: () => undefined,
          closeAllConnections: () => undefined,
        }),
        launch: () => {
          const child = new EventEmitter();
          Object.assign(child, {
            pid: 42,
            exitCode: null,
            signalCode: null,
            stdout: new PassThrough(),
            stderr: new PassThrough(),
          });
          child.kill = () => {
            queueMicrotask(() => child.emit('close'));
            return true;
          };
          children.push(child);
          return child;
        },
        probeHttps: async () => true,
      }),
  });
  const server = await startPublicationWorker(registry, control, kind);
  t.after(async () => {
    const active = registry.statuses().filter((s) => !['stopped', 'failed'].includes(s.state));
    await Promise.all(active.map((s) => registry.stop(s.siteId)));
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const client = () =>
    new DetachedQuickTunnelRegistry({
      kind,
      control: () => control,
      launch: () => assert.fail('unexpected worker launch'),
    });
  return { client, children, control };
}

test('Node IPC reconnects independently without changing legacy static sessions', async (t) => {
  const sites = await fixture(t, 'site');
  const nodes = await fixture(t, 'node');
  const site = sites.client();
  const node = nodes.client();
  await site.start(siteId);
  await node.start(nodeId);
  sites.children[0].stdout.write('https://static-fixture.trycloudflare.com\n');
  nodes.children[0].stdout.write('https://node-fixture.trycloudflare.com\n');
  const before = await site.status(siteId);
  const reopened = nodes.client();
  const status = await reopened.status(nodeId);
  assert.equal(status.url, 'https://node-fixture.trycloudflare.com');
  assert.equal((await reopened.statuses()).length, 1);
  assert.equal(before.url, 'https://static-fixture.trycloudflare.com');
  await assert.rejects(reopened.start(siteId), RangeError);
  await assert.rejects(site.stop(nodeId), RangeError);
  const wrongKind = new DetachedQuickTunnelRegistry({
    kind: 'node',
    control: () => sites.control,
    launch: () => assert.fail('must not launch over existing static socket'),
  });
  await assert.rejects(wrongKind.statuses(), /Invalid publication worker inventory/);
  await assert.rejects(wrongKind.start(nodeId), /Invalid publication worker status/);
  assert.equal((await reopened.stop(nodeId)).state, 'stopped');
  assert.deepEqual(await site.status(siteId), before);
  assert.equal(sites.children.length, 1);
  assert.equal(nodes.children.length, 1);
});

async function assertProductionWorker(t, kind) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-' + kind + '-worker-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env = {
    HOME: home,
    PATH: process.env.PATH ?? '',
    ...(kind === 'python' ? { POCKETHOST_PYTHON_CONTAINER: 'pockethost-python-qa' } : {}),
  };
  const moduleUrl = new URL('../../src/modules/host/quick-tunnel-control.mjs', import.meta.url)
    .href;
  const workerUrl = new URL('../../src/modules/host/quick-tunnel-worker.mjs', import.meta.url);
  const worker = fileURLToPath(workerUrl);
  const setup = [
    'import { publicationControl } from ' + JSON.stringify(moduleUrl) + ';',
    'console.log(JSON.stringify(publicationControl(true, ' + JSON.stringify(kind) + ')));',
  ].join('\n');
  const args = ['--input-type=module', '-e', setup];
  const options = { cwd: home, env, timeout: 5000 };
  const { stdout } = await promisify(execFile)(process.execPath, args, options);
  const control = JSON.parse(stdout);
  const child = spawn(process.execPath, [worker, '--' + kind], {
    cwd: home,
    env,
    stdio: 'ignore',
  });
  const exited = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await exited;
  });
  const read = () =>
    new Promise((resolve) => {
      const req = request(
        {
          socketPath: control.socketPath,
          path: '/statuses',
          headers: { 'x-publication-control': control.secret },
          timeout: 1000,
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => resolve({ status: res.statusCode, body }));
        },
      );
      req.on('error', () => resolve(null));
      req.on('timeout', () => req.destroy());
      req.end();
    });
  let observed;
  for (let attempt = 0; attempt < 50; attempt++) {
    observed = await read();
    if (observed || child.exitCode !== null) break;
    await delay(100);
  }
  assert.deepEqual(observed, { status: 200, body: '[]' });
}

test('production Node worker can start empty and serve private IPC without launching a connector', async (t) => {
  await assertProductionWorker(t, 'node');
});

test('production Python worker can start empty and serve private IPC without launching a connector', async (t) => {
  await assertProductionWorker(t, 'python');
});

test('Python worker IPC reconnects independently of Static and Node', async (t) => {
  const python = await fixture(t, 'python');
  const sites = await fixture(t, 'site');
  const nodes = await fixture(t, 'node');
  const id = 'python-' + 'a'.repeat(32);
  await sites.client().start(siteId);
  await nodes.client().start(nodeId);
  await python.client().start(id);
  python.children[0].stdout.write('https://python-ipc.trycloudflare.com\n');
  const reopened = python.client();
  assert.equal((await reopened.status(id)).url, 'https://python-ipc.trycloudflare.com');
  await assert.rejects(reopened.stop(nodeId), RangeError);
  assert.equal((await reopened.stop(id)).state, 'stopped');
  assert.equal((await sites.client().status(siteId)).state, 'starting');
  assert.equal((await nodes.client().status(nodeId)).state, 'starting');
});
