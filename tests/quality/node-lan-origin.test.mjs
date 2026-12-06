import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveNodeLanPort } from '../../src/modules/host/node-lan-origin.mjs';
import { nodeLanPort, setNodeLanPort } from '../../src/modules/host/node-lan-ports.ts';

const id = 'node-' + 'a'.repeat(32);
const other = 'node-' + 'b'.repeat(32);

test('LAN port selection requires one catalog project and the same attested runtime port', async () => {
  const calls = [];
  const records = new Map([
    [id, { port: 19300 }],
    [other, { port: 19301 }],
  ]);
  let result = { projectId: id, port: 19300 };
  const resolver = {
    projects: () => [{ id }, { id: other }],
    readRecord: (projectId) => records.get(projectId),
    target: (projectId) => {
      calls.push(projectId);
      return result;
    },
  };
  assert.deepEqual(await resolveNodeLanPort(19300, resolver), result);
  assert.deepEqual(calls, [id]);
  assert.equal(await resolveNodeLanPort(19302, resolver), null);
  result = { projectId: other, port: 19300 };
  assert.equal(await resolveNodeLanPort(19300, resolver), null);
  result = { projectId: id, port: 19301 };
  assert.equal(await resolveNodeLanPort(19300, resolver), null);
  result = null;
  assert.equal(await resolveNodeLanPort(19300, resolver), null);
  records.set(other, { port: 19300 });
  const count = calls.length;
  assert.equal(await resolveNodeLanPort(19300, resolver), null);
  assert.equal(calls.length, count);
});

test('only registered listener ports are reported; close clears availability', () => {
  assert.equal(nodeLanPort(19300), null);
  setNodeLanPort(19300, true);
  try {
    assert.equal(nodeLanPort(19300), 19300);
    assert.equal(nodeLanPort(19301), null);
    assert.equal(nodeLanPort(null), null);
    assert.throws(() => setNodeLanPort(8787, true), RangeError);
  } finally {
    setNodeLanPort(19300, false);
  }
  assert.equal(nodeLanPort(19300), null);
});
