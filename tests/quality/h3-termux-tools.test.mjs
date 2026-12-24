import assert from 'node:assert/strict';
import test from 'node:test';
import {
  H3_TOOLS,
  readTermuxToolInventory,
  TERMUX_CAPABILITIES,
  readTermuxCapabilityInventory,
  readTermuxCapabilityPackages,
} from '../../src/modules/host/termux-tool-inventory.ts';

test('H3 probes exactly four fixed commands without invoking any executable', () => {
  const calls = [];
  const inventory = readTermuxToolInventory((name) => {
    calls.push(name);
    return name === 'restic' ? 'detected' : 'not-detected';
  });
  assert.equal(inventory.version, 1);
  assert.equal(inventory.mode, 'read-only');
  assert.deepEqual(
    calls,
    H3_TOOLS.map((item) => item.executable),
  );
  assert.deepEqual(
    inventory.tools.map((item) => item.id),
    H3_TOOLS.map((item) => item.id),
  );
  assert.equal(inventory.tools[0].state, 'detected');
  assert.ok(!JSON.stringify(inventory).includes('/data/'));
});
test('H3 unknown tools and permission failures do not become installed or executable', () => {
  const data = readTermuxToolInventory(() => 'unavailable');
  assert.ok(data.tools.every((item) => item.state === 'unavailable'));
  assert.equal(Object.hasOwn(data, 'commands'), false);
});

test('capability inventory is fixed, additive and never claims runtime readiness', () => {
  const calls = [];
  const data = readTermuxCapabilityInventory((name) => {
    calls.push(name);
    return name === 'node' ? 'detected' : name === 'python' ? 'unavailable' : 'not-detected';
  });
  assert.equal(data.version, 1);
  assert.equal(data.mode, 'read-only');
  assert.equal(data.evidence, 'file-presence-only');
  assert.equal(data.capabilities.length, 14);
  assert.deepEqual(
    calls,
    TERMUX_CAPABILITIES.map((item) => item.executable),
  );
  assert.equal(new Set(calls).size, calls.length);
  assert.equal(data.capabilities.find((item) => item.id === 'nodejs').state, 'detected');
  assert.equal(data.capabilities.find((item) => item.id === 'python').state, 'unavailable');
  assert.equal(data.capabilities.find((item) => item.id === 'postgresql').state, 'not-detected');
  assert.equal(data.capabilities.find((item) => item.id === 'cloudcmd').packageCandidate, null);
  assert.ok(data.capabilities.every((item) => item.readiness === 'unverified'));
  assert.ok(!JSON.stringify(data).includes('/data/'));
  assert.equal(H3_TOOLS.length, 4);
});

test('package evidence resolves Node LTS without inferring readiness or file presence', async () => {
  const report = await readTermuxCapabilityPackages(
    async () => ({
      state: 'available',
      packages: [
        { name: 'nodejs-lts', version: '24.22.3' },
        { name: 'python', version: '3.14.10' },
      ],
    }),
    () => 'not-detected',
  );
  const byId = Object.fromEntries(report.capabilities.map((item) => [item.id, item]));
  assert.equal(report.packageEvidence, 'available');
  assert.deepEqual(byId.nodejs.packageCandidates, ['nodejs', 'nodejs-lts']);
  assert.deepEqual(byId.nodejs.installedPackages, [{ name: 'nodejs-lts', version: '24.22.3' }]);
  assert.equal(byId.nodejs.packageState, 'installed');
  assert.equal(byId.nodejs.state, 'not-detected');
  assert.equal(byId.nodejs.readiness, 'unverified');
  assert.equal(byId.python.packageState, 'installed');
  assert.equal(byId.redis.packageState, 'not-recorded');
  assert.equal(byId.cloudcmd.packageState, 'not-applicable');
  const unknown = await readTermuxCapabilityPackages(
    async () => ({ state: 'unavailable', packages: [] }),
    () => 'detected',
  );
  assert.equal(unknown.capabilities.find((item) => item.id === 'redis').packageState, 'unknown');
  assert.ok(unknown.capabilities.every((item) => item.readiness === 'unverified'));
});
