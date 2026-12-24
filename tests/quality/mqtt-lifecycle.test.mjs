import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MqttLifecycle, MQTT_PACKAGE_RUN_SHAS } from '../../src/modules/host/mqtt-lifecycle.ts';

function fixture(accepted = undefined) {
  const prefix = mkdtempSync(path.join(os.tmpdir(), 'pockethost-mqtt-'));
  const root = path.join(prefix, 'var/service');
  const unit = path.join(root, 'mosquitto');
  const proc = path.join(prefix, 'proc/98');
  const binary = path.join(prefix, 'bin/mosquitto');
  const run = '#!/bin/sh\nexec mosquitto\n';
  for (const folder of [unit, proc, path.dirname(binary)]) mkdirSync(folder, { recursive: true });
  writeFileSync(binary, '');
  writeFileSync(path.join(unit, 'run'), run, { mode: 0o700 });
  writeFileSync(path.join(unit, 'down'), '');
  symlinkSync(binary, path.join(proc, 'exe'));
  writeFileSync(path.join(proc, 'stat'), '98 (mosquitto) ' + Array(20).fill('1').join(' '));
  let running = false;
  const calls = [];
  const host = new MqttLifecycle(
    prefix,
    accepted ?? createHash('sha256').update(run).digest('hex'),
    (_binary, args) =>
      args[0] === '-S'
        ? 'mosquitto: ' + args[1]
        : running
          ? 'run: ' + unit + ': (pid 98) 1s'
          : 'down: ' + unit + ': 1s',
    async (bin, args) => {
      calls.push([path.basename(bin), ...args]);
      if (args[2] === 'start') running = true;
      if (args[2] === 'stop') running = false;
      if (args[2] === 'restart')
        writeFileSync(path.join(proc, 'stat'), '98 (mosquitto) ' + Array(20).fill('2').join(' '));
      if (bin.endsWith('/sv-enable')) {
        rmSync(path.join(unit, 'down'));
        setTimeout(() => {
          running = true;
        }, 25);
      }
      if (bin.endsWith('/sv-disable')) {
        writeFileSync(path.join(unit, 'down'), '');
        setTimeout(() => {
          running = false;
        }, 25);
      }
    },
    path.join(prefix, 'proc'),
  );
  return { prefix, unit, host, calls };
}

test('verified MQTT supports exactly the requested operations and readback', async () => {
  const f = fixture();
  try {
    assert.deepEqual(f.host.inspect(), { verified: true, state: 'stopped', autostart: false });
    await assert.rejects(f.host.apply('register'));
    assert.equal(f.calls.length, 0);
    assert.equal((await f.host.apply('start')).state, 'running');
    assert.equal((await f.host.apply('restart')).state, 'running');
    assert.equal((await f.host.apply('stop')).state, 'stopped');
    assert.deepEqual(await f.host.apply('enable'), {
      verified: true,
      state: 'running',
      autostart: true,
    });
    assert.deepEqual(await f.host.apply('disable'), {
      verified: true,
      state: 'stopped',
      autostart: false,
    });
    assert.equal(f.calls.length, 5);
    assert.deepEqual(await f.host.apply('disable'), {
      verified: true,
      state: 'stopped',
      autostart: false,
    });
    assert.equal(f.calls.length, 5);
  } finally {
    rmSync(f.prefix, { recursive: true, force: true });
  }
});

test('modified run script refuses every operation without a command', async () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.unit, 'run'), 'changed');
    assert.equal(f.host.inspect().verified, false);
    for (const action of ['start', 'stop', 'restart', 'enable', 'disable'])
      await assert.rejects(f.host.apply(action));
    assert.deepEqual(f.calls, []);
  } finally {
    rmSync(f.prefix, { recursive: true, force: true });
  }
});

test('current and historical package digests are narrowly allowlisted, not arbitrary package-owned scripts', async () => {
  assert.deepEqual(
    [...MQTT_PACKAGE_RUN_SHAS],
    [
      'e27da836e544ccbe43b7da2136ee14eb9e7aa79b867aa0959fd61e8cd8e1b766',
      '6876e06d9f5795cae3b41dfc90826c5c58ce3f02a0d599fffd2a4bf8639aa444',
    ],
  );
  const f = fixture(MQTT_PACKAGE_RUN_SHAS);
  try {
    assert.equal(f.host.inspect().verified, false);
    await assert.rejects(f.host.apply('start'));
    assert.equal(f.calls.length, 0);
  } finally {
    rmSync(f.prefix, { recursive: true, force: true });
  }
  const exact = createHash('sha256').update('#!/bin/sh\nexec mosquitto\n').digest('hex');
  const g = fixture([...MQTT_PACKAGE_RUN_SHAS, exact]);
  try {
    assert.deepEqual(g.host.inspect(), { verified: true, state: 'stopped', autostart: false });
    assert.equal((await g.host.apply('start')).state, 'running');
  } finally {
    rmSync(g.prefix, { recursive: true, force: true });
  }
});
