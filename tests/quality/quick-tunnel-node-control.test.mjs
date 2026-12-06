import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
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
