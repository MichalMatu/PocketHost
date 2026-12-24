import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pythonElapsedSeconds,
  readPythonProcessMetrics,
} from '../../src/modules/host/python-process-metrics.ts';
import { observedTicks } from '../../src/modules/host/node-runit-probes.ts';

test('Python process metrics never invent clock rate or accept a stale PID start', () => {
  assert.equal(pythonElapsedSeconds('12500', 100, 140.9), 15);
  assert.equal(pythonElapsedSeconds('12500', null, 140.9), null);
  assert.equal(pythonElapsedSeconds('15000', 100, 140.9), null);
  assert.equal(pythonElapsedSeconds('invalid', 100, 140.9), null);
  const ticks = observedTicks(process.pid);
  if (ticks !== null) {
    assert.equal(readPythonProcessMetrics({ pid: process.pid, startTicks: ticks + '0' }), null);
    const value = readPythonProcessMetrics({ pid: process.pid, startTicks: ticks });
    assert.equal(value?.pid, process.pid);
    assert.equal(value?.startTicks, ticks);
    assert.ok(value.memoryBytes === null || value.memoryBytes > 0);
    assert.ok(value.uptimeSeconds === null || value.uptimeSeconds >= 0);
  }
});
