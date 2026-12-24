import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readTermuxIntegrationCatalog } from '../../src/modules/host/termux-integration-catalog.ts';
import { readTermuxCapabilityPackages } from '../../src/modules/host/termux-tool-inventory.ts';
import { ResticWorkspaceAdmin } from '../../src/modules/host/termux-restic-admin.ts';
import { WorkspaceFiles } from '../../src/modules/host/termux-admin.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';
import { createServer } from 'node:http';
import {
  observeOwnedNodeReadiness,
  probeOwnedNodeReadiness,
} from '../../src/modules/host/node-runit-probes.ts';

const packages = () =>
  readTermuxCapabilityPackages(
    async () => ({ state: 'available', packages: [] }),
    () => 'detected',
  );

const fixture = (health = [], overrides = {}) => ({
  nodeProjectsForRunit: { list: () => health.map((_, i) => ({ id: String(i) })) },
  nodeRuntimeForRunit: { health: async (id) => health[Number(id)] },
  cloudflare: { inspect: () => ({ runit: { state: 'stopped' }, process: null }) },
  restic: { inspectConfiguration: () => 'not-configured' },
  nodeBackup: { inspectConfiguration: () => 'configured' },
  terminal: { status: () => ({ running: false }) },
  ...overrides,
});

const states = async (sources, enabled = true) => {
  const report = await readTermuxIntegrationCatalog(sources, packages, enabled);
  assert.equal(report.capabilities.length, 14);
  assert.equal(report.evidence, 'file-presence-dpkg-and-readiness');
  return Object.fromEntries(report.capabilities.map(({ id, readiness }) => [id, readiness]));
};

test('readiness only claims observed adapter scope, not executable or package health', async () => {
  const result = await states(fixture([{ state: 'running', ready: true }]));
  assert.equal(result.nodejs, 'healthy');
  assert.equal(result.cloudflared, 'stopped');
  assert.equal(result.restic, 'configured');
  assert.equal(result.ttyd, 'stopped');
  assert.equal(result['proot-distro'], 'not-applicable');
  for (const id of [
    'python',
    'php',
    'php-fpm',
    'postgresql',
    'redis',
    'nginx',
    'syncthing',
    'cloudcmd',
    'termux-api',
  ])
    assert.equal(result[id], 'unknown');
  assert.ok((await packages()).capabilities.every((item) => item.readiness === 'unverified'));
});

test('Node aggregation distinguishes missing, stopped, mixed, not ready and unknown', async () => {
  const ready = { state: 'running', ready: true };
  const stopped = { state: 'stopped', ready: null };
  const missing = { state: 'not-provisioned', ready: null };
  const unknown = { state: 'unknown', ready: null };
  for (const [health, expected] of [
    [[], 'not-configured'],
    [[missing], 'not-configured'],
    [[stopped, missing], 'stopped'],
    [[ready, missing], 'healthy'],
    [[ready, stopped], 'mixed'],
    [[ready, unknown], 'unknown'],
    [[ready, { state: 'running', ready: null }], 'unknown'],
    [[ready, { state: 'running', ready: false }], 'not-ready'],
    [Array(9).fill(ready), 'healthy'],
    [[ready, ...Array(63).fill(missing)], 'healthy'],
    [Array(65).fill(ready), 'unknown'],
  ]) {
    assert.equal((await states(fixture(health))).nodejs, expected);
  }
  assert.equal((await states(fixture([ready]), false)).nodejs, 'unknown');
});

test('failed observations stay local and process running is not service health', async () => {
  const result = await states(
    fixture([], {
      nodeProjectsForRunit: {
        list: () => {
          throw Error('unavailable');
        },
      },
      cloudflare: { inspect: () => ({ runit: { state: 'running', error: null }, process: {} }) },
      restic: {
        inspectConfiguration: () => {
          throw Error('unavailable');
        },
      },
      nodeBackup: { inspectConfiguration: () => 'not-configured' },
      terminal: { status: () => ({ running: true }) },
    }),
  );
  assert.equal(result.nodejs, 'unknown');
  assert.equal(result.cloudflared, 'running');
  assert.equal(result.restic, 'unknown');
  assert.equal(result.ttyd, 'running');
  assert.equal(
    (
      await states(
        fixture([], {
          cloudflare: { inspect: () => ({ runit: { state: 'running' }, process: null }) },
        }),
      )
    ).cloudflared,
    'unknown',
  );
});

test('Restic configuration read never creates directories or reads key contents', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'pockethost-readiness-'));
  try {
    const workspace = path.join(root, 'missing-workspace');
    const state = path.join(root, 'state');
    const restic = new ResticWorkspaceAdmin(new WorkspaceFiles(workspace), state);
    assert.equal(restic.inspectConfiguration(), 'not-configured');
    assert.equal(existsSync(state), false);
    mkdirSync(state);
    mkdirSync(path.join(state, 'repo'));
    assert.equal(restic.inspectConfiguration(), 'unknown');
    writeFileSync(path.join(state, 'password'), 'x'.repeat(48), { mode: 0o600 });
    assert.equal(restic.inspectConfiguration(), 'unknown');
    writeFileSync(path.join(state, 'repo', 'config'), 'fixture');
    assert.equal(restic.inspectConfiguration(), 'configured');
    assert.equal(existsSync(workspace), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Node catalog shares one finite observation deadline and expired health skips project reads', async () => {
  const deadlines = [];
  const result = await states(
    fixture([{}, {}], {
      nodeRuntimeForRunit: {
        health: async (_id, deadline) => {
          deadlines.push(deadline);
          assert.ok(deadline > performance.now() && deadline <= performance.now() + 4000);
          return { state: 'running', ready: true };
        },
      },
    }),
  );
  assert.equal(result.nodejs, 'healthy');
  assert.equal(deadlines.length, 2);
  assert.equal(deadlines[0], deadlines[1]);
  assert.deepEqual(await new NodeRunitHost().health('invalid', performance.now() - 1), {
    state: 'unknown',
    release: null,
    ready: null,
  });
});

test('readiness distinguishes a positive, negative and missing HTTP observation', async (t) => {
  const nonce = 'c'.repeat(48);
  let mode = 'positive';
  const server = createServer((_req, res) => {
    if (mode === 'silent') return;
    if (mode === 'negative') {
      res.writeHead(503);
      res.end();
      return;
    }
    res.writeHead(200, { 'X-PocketHost-Ready': nonce });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const port = server.address().port;
  assert.equal(await observeOwnedNodeReadiness(port, nonce, 1500), true);
  assert.equal(await observeOwnedNodeReadiness(port, 'd'.repeat(48), 1500), false);
  mode = 'negative';
  assert.equal(await observeOwnedNodeReadiness(port, nonce, 1500), false);
  mode = 'silent';
  assert.equal(await observeOwnedNodeReadiness(port, nonce, 100), null);
  assert.equal(await probeOwnedNodeReadiness(port, nonce, 100), false);
});
