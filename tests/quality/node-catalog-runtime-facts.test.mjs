import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readNodeCatalogRuntimeFacts } from '../../src/modules/host/node-catalog-runtime-facts.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';

const ids = Array.from({ length: 8 }, (_, index) => 'node-' + String(index + 1).repeat(32));
const release = 'r-' + 'a'.repeat(32);

function record(index, desired = 'running') {
  return {
    schema: 1,
    owner: 'pockethost-node-runit',
    projectId: ids[index],
    unit: nodeHostingUnitName(ids[index]),
    port: 19300 + index,
    desired,
    activeRelease: release,
    lastGoodRelease: release,
    process: desired === 'running' ? { pid: 100 + index, ticks: '123' } : null,
    readinessNonce: 'a'.repeat(48),
    history: [],
  };
}

function fixture(values) {
  const entries = new Map(values.map((value, index) => [ids[index], value]));
  const calls = { list: 0, record: 0, observe: 0, unitState: 0, ticks: 0 };
  const observations = new Map();
  const reader = {
    listIds: () => {
      calls.list++;
      return [...entries.keys()];
    },
    readRecord: (id) => {
      calls.record++;
      const value = entries.get(id);
      if (value === undefined) throw new Error('Unverified record');
      return structuredClone(value);
    },
    observe: (id, candidate, deadline) => {
      calls.observe++;
      assert.equal(candidate, entries.get(id).activeRelease);
      assert.equal(deadline, 4000);
      return observations.get(id) ?? entries.get(id).process;
    },
    unitState: () => {
      calls.unitState++;
      return 'down';
    },
    ticks: () => {
      calls.ticks++;
      return '123';
    },
    now: () => 0,
  };
  return { entries, calls, observations, reader };
}

const states = (reader) => readNodeCatalogRuntimeFacts(reader).map((fact) => fact.state);

test('catalog separates eight source entries from verified runtime state with bounded work', () => {
  const staleStopped = { ...record(6, 'stopped'), process: { pid: 106, ticks: '123' } };
  const f = fixture([
    record(0),
    record(1, 'stopped'),
    null,
    record(3),
    record(4),
    record(5),
    staleStopped,
    record(7),
  ]);
  f.observations.set(ids[3], { pid: 103, ticks: '999' });
  f.observations.set(ids[4], 'down');
  f.observations.set(ids[5], 'unknown');
  assert.deepEqual(states(f.reader), [
    'running',
    'stopped',
    'not-provisioned',
    'unknown',
    'unknown',
    'unknown',
    'unknown',
    'running',
  ]);
  assert.deepEqual(f.calls, { list: 2, record: 16, observe: 5, unitState: 1, ticks: 2 });
});

test('catalog rejects both sides of port conflicts without observing their processes', () => {
  const f = fixture([record(0), { ...record(1), port: 19300 }, record(2), null]);
  assert.deepEqual(states(f.reader), ['unknown', 'unknown', 'running', 'not-provisioned']);
  assert.equal(f.calls.observe, 1);
});

test('unreadable or foreign ownership prevents positive allocated runtime claims', () => {
  for (const foreign of [undefined, { ...record(1), projectId: ids[0] }]) {
    const f = fixture([record(0), foreign, null]);
    assert.deepEqual(states(f.reader), ['unknown', 'unknown', 'not-provisioned']);
    assert.equal(f.calls.observe, 0);
  }
});

test('catalog rejects changed release and stale process ticks after observation', () => {
  const f = fixture([record(0), record(1), record(2)]);
  const observe = f.reader.observe;
  f.reader.observe = (id, candidate, deadline) => {
    const proof = observe(id, candidate, deadline);
    if (id === ids[0]) {
      f.entries.set(id, { ...f.entries.get(id), activeRelease: 'r-' + 'b'.repeat(32) });
    }
    return proof;
  };
  f.reader.ticks = (pid) => (pid === 101 ? '456' : '123');
  assert.deepEqual(states(f.reader), ['unknown', 'unknown', 'running']);
});

test('shared deadline stops further observations and incomplete inventory is unknown', () => {
  const f = fixture([record(0), record(1)]);
  let now = 0;
  f.reader.now = () => now;
  const observe = f.reader.observe;
  f.reader.observe = (...args) => {
    const proof = observe(...args);
    now = 4000;
    return proof;
  };
  assert.deepEqual(states(f.reader), ['unknown', 'unknown']);
  assert.deepEqual(f.calls, { list: 1, record: 2, observe: 1, unitState: 0, ticks: 0 });
  const changing = fixture([null]);
  const list = changing.reader.listIds;
  changing.reader.listIds = () => {
    const result = list();
    return changing.calls.list === 2 ? [...result, ids[1]] : result;
  };
  assert.deepEqual(states(changing.reader), ['unknown']);
  const expandedIds = Array.from(
    { length: 64 },
    (_, index) => 'node-' + index.toString(16).padStart(32, '0'),
  );
  const expanded = fixture([]);
  expanded.reader.listIds = () => expandedIds;
  expanded.reader.readRecord = () => null;
  assert.deepEqual(states(expanded.reader), Array(64).fill('not-provisioned'));
  assert.equal(expanded.calls.observe, 0);
  const oversized = fixture([]);
  oversized.reader.listIds = () => [...expandedIds, 'node-' + 'f'.repeat(32)];
  assert.throws(() => states(oversized.reader), /inventory/);
  assert.equal(oversized.calls.record, 0);
});

test('actual host projection is inert and refuses an unregistered unit collision', (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-catalog-runtime-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'projects');
  const services = path.join(home, 'services');
  const logs = path.join(home, 'logs');
  mkdirSync(services, { mode: 0o700 });
  mkdirSync(logs, { mode: 0o700 });
  const project = new NodeProjectHost(root).create('Catalog fixture');
  const host = new NodeRunitHost(root, services, logs);
  assert.deepEqual(host.catalogRuntimeFacts(), [{ id: project.id, state: 'not-provisioned' }]);
  mkdirSync(path.join(services, nodeHostingUnitName(project.id)), { mode: 0o700 });
  assert.deepEqual(host.catalogRuntimeFacts(), [{ id: project.id, state: 'unknown' }]);
});
