import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import {
  QuickTunnelRegistry,
  QuickTunnelSession,
} from '../../src/modules/host/quick-tunnel-session.mjs';

const nodeId = (index) => 'node-' + index.toString(16).padStart(32, '0');
const siteId = (index) => 'site-' + index.toString(16).padStart(32, '0');
const pythonId = (index) => 'python-' + index.toString(16).padStart(32, '0');

function fixture(kind, resolveOwnedNode = (projectId) => ({ projectId, port: 19300 })) {
  const calls = [];
  const children = [];
  const createSession = () =>
    new QuickTunnelSession({
      kind,
      resolveOwnedNode,
      resolveOwnedPython: resolveOwnedNode,
      resolveSite: () => ({ port: 19080, path: '/' }),
      openOrigin: async (options) => {
        calls.push(['origin', options.projectId ?? options.siteId]);
        return {
          address: () => ({ address: '127.0.0.1', port: 32123 }),
          close: () => undefined,
          closeAllConnections: () => undefined,
        };
      },
      launch: () => {
        const child = new EventEmitter();
        Object.assign(child, {
          pid: 42,
          exitCode: null,
          signalCode: null,
          stdout: new PassThrough(),
          stderr: new PassThrough(),
        });
        child.kill = (signal) => {
          calls.push(['stop', child]);
          queueMicrotask(() => {
            child.signalCode = signal;
            child.emit('close');
          });
          return true;
        };
        children.push(child);
        return child;
      },
      probeHttps: async () => true,
    });
  return { registry: new QuickTunnelRegistry({ kind, createSession }), calls, children };
}

test('eight Node sessions do not consume static publication slots', async () => {
  const nodes = fixture('node');
  const sites = fixture('site');
  const ids = Array.from({ length: 8 }, (_, index) => nodeId(index));
  const staticIds = Array.from({ length: 8 }, (_, index) => siteId(index));
  await Promise.all(ids.map((id) => nodes.registry.start(id)));
  await Promise.all(staticIds.map((id) => sites.registry.start(id)));
  assert.equal(nodes.children.length, 8);
  assert.equal(sites.children.length, 8);
  for (const [index, child] of nodes.children.entries()) {
    child.stdout.write('https://node-' + index + '.trycloudflare.com\n');
  }
  await Promise.resolve();
  assert.equal(nodes.registry.status(ids[2]).url, 'https://node-2.trycloudflare.com');
  await assert.rejects(nodes.registry.start(nodeId(8)), /limit reached/);
  await assert.rejects(nodes.registry.start(ids[0]), /already exists/);
  await assert.rejects(nodes.registry.stop(staticIds[0]), RangeError);
  await assert.rejects(sites.registry.start(ids[0]), RangeError);
  assert.equal((await nodes.registry.stop(ids[0])).state, 'stopped');
  assert.equal(nodes.registry.status(ids[2]).state, 'url-assigned');
  assert.equal(sites.registry.statuses().filter((s) => s.state === 'starting').length, 8);
  const stoppedChildren = nodes.calls.filter(([action]) => action === 'stop');
  assert.deepEqual(stoppedChildren, [['stop', nodes.children[0]]]);
  assert.equal(sites.calls.filter(([action]) => action === 'stop').length, 0);
  await nodes.registry.start(nodeId(8));
  assert.equal(nodes.registry.statuses().length, 8);
  await Promise.all([...ids.slice(1), nodeId(8)].map((id) => nodes.registry.stop(id)));
  await Promise.all(staticIds.map((id) => sites.registry.stop(id)));
});

test('missing or mismatched Node ownership never opens an origin or connector', async () => {
  for (const target of [null, { projectId: nodeId(1), port: 19300 }]) {
    const { registry, calls, children } = fixture('node', async () => target);
    const status = await registry.start(nodeId(0));
    assert.equal(status.state, 'failed');
    assert.equal(status.reason, 'owned-node-not-running');
    assert.deepEqual(calls, []);
    assert.deepEqual(children, []);
  }
  assert.throws(() => new QuickTunnelRegistry({ kind: 'node' }), /session factory/);
  assert.throws(() => new QuickTunnelSession({ kind: 'node' }), /owned target resolver/);
});

test('stop during pending Node admission never launches a late connector', async () => {
  let complete;
  const pending = new Promise((resolve) => {
    complete = resolve;
  });
  const { registry, calls, children } = fixture('node', () => pending);
  const started = registry.start(nodeId(0));
  assert.equal(registry.status(nodeId(0)).state, 'starting');
  await assert.rejects(registry.start(nodeId(0)), /already exists/);
  const stopped = registry.stop(nodeId(0));
  complete({ projectId: nodeId(0), port: 19300 });
  assert.equal((await started).state, 'stopped');
  assert.equal((await stopped).state, 'stopped');
  assert.deepEqual(calls, []);
  assert.deepEqual(children, []);
});

test('Python shares session lifecycle, rejects foreign targets and isolates siblings', async () => {
  const python = fixture('python', (projectId) => ({ projectId, port: 19400 }));
  const first = pythonId(0);
  const second = pythonId(1);
  await python.registry.start(first);
  await python.registry.start(second);
  python.children[0].stdout.write('https://python-fixture.trycloudflare.com\n');
  await Promise.resolve();
  assert.equal(python.registry.status(first).url, 'https://python-fixture.trycloudflare.com');
  assert.equal(python.registry.status(second).state, 'starting');
  await assert.rejects(python.registry.start(nodeId(0)), RangeError);
  assert.equal((await python.registry.stop(first)).state, 'stopped');
  assert.equal(python.registry.status(second).state, 'starting');
  python.children[1].emit('close');
  assert.equal(python.registry.status(second).state, 'failed');
  const foreign = fixture('python', () => ({ projectId: second, port: 19400 }));
  assert.equal((await foreign.registry.start(first)).reason, 'owned-python-not-running');
  assert.deepEqual(foreign.children, []);
});
