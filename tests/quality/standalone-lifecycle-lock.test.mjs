import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import {
  acquireStandaloneLifecycleLock,
  inspectStandaloneLifecycleLock,
} from '../../src/modules/host/termux-file-attestation.ts';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-lifecycle-lock-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return {
    register: path.join(root, 'registry.json'),
    lock: path.join(root, '.h3-standalone-lifecycle.lock'),
  };
}

test('standalone lock records exact active process; neither active nor stale owner can be stolen', (t) => {
  const { register, lock } = fixture(t);
  assert.equal(inspectStandaloneLifecycleLock(register), 'absent');
  const release = acquireStandaloneLifecycleLock(register);
  try {
    const proof = JSON.parse(fs.readFileSync(lock, 'utf8'));
    assert.equal(proof.pid, process.pid);
    assert.match(proof.startTicks, /^\d+$/);
    assert.equal(inspectStandaloneLifecycleLock(register), 'active');
    assert.throws(() => acquireStandaloneLifecycleLock(register), /active lock/);
    const original = fs.readFileSync(lock, 'utf8');
    assert.equal(JSON.parse(original).startTicks, proof.startTicks);
  } finally {
    release();
  }
  const stale = JSON.stringify({ version: 1, pid: process.pid, startTicks: '0' });
  fs.writeFileSync(lock, stale, { mode: 0o600, flag: 'wx' });
  assert.equal(inspectStandaloneLifecycleLock(register), 'stale');
  assert.throws(() => acquireStandaloneLifecycleLock(register), /stale lock/);
  assert.equal(fs.readFileSync(lock, 'utf8'), stale);
  fs.writeFileSync(lock, '', { mode: 0o600 });
  assert.equal(inspectStandaloneLifecycleLock(register), 'unknown');
  assert.throws(() => acquireStandaloneLifecycleLock(register), /unknown lock/);
  assert.ok(fs.existsSync(lock));
});

test('release never removes a replaced lock inode; subsequent acquire refuses the unknown lock', (t) => {
  const { register, lock } = fixture(t);
  const release = acquireStandaloneLifecycleLock(register);
  fs.renameSync(lock, lock + '.original');
  fs.writeFileSync(lock, 'other', { mode: 0o600, flag: 'wx' });
  assert.throws(release, /identity changed|lock changed/);
  assert.equal(fs.readFileSync(lock, 'utf8'), 'other');
  assert.ok(fs.existsSync(lock + '.original'));
  assert.equal(inspectStandaloneLifecycleLock(register), 'unknown');
  assert.throws(() => acquireStandaloneLifecycleLock(register), /unknown lock/);
});
