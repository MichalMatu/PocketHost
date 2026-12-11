import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyRecoveryCause,
  finishRecoveryAttempt,
  readRecoveryRecord,
  recordManualRunning,
  recordRecoveryAttempt,
  recordStopIntent,
  recoverySettingsView,
  updateRecoverySettings,
} from '../../src/shared/hosting-recovery-record.ts';

const policy = { readinessTimeoutMs: 10000, cooldownMs: 30000, maxAttempts: 3 };
const observed = {
  observed: 'stopped',
  ready: null,
  requestedAtMs: null,
  nowMs: 50000,
  owned: true,
  manuallyDisabled: false,
  cause: 'crash',
  releaseVerified: true,
  stoppedVerified: true,
  operationPending: false,
};
const enabled = () => ({
  ...readRecoveryRecord(undefined, 'running'),
  revision: 1,
  restartOnCrash: true,
});
const start = (r, o = observed) => recordRecoveryAttempt(r, r.revision, policy, o);

test('legacy records have no automatic execution permission; malformed records fail closed', () => {
  const legacy = readRecoveryRecord(undefined, 'running');
  assert.equal(legacy.revision, 0);
  assert.throws(() => start(legacy), /not eligible/);
  const stored = enabled();
  assert.deepEqual(readRecoveryRecord(JSON.parse(JSON.stringify(stored)), 'stopped'), stored);
  for (const raw of [
    null,
    { ...stored, schema: 2 },
    { ...stored, restartOnCrash: 'true' },
    { ...stored, pending: true },
    { ...stored, attempts: 1 },
    { ...stored, extra: true },
  ])
    assert.throws(() => readRecoveryRecord(raw, 'running'), /Invalid recovery record/);
});

test('attempt is recorded before execution and survives a reload without replay', () => {
  const initial = enabled();
  const attempt = start(initial);
  assert.equal(attempt.pending, true);
  assert.equal(attempt.attempts, 1);
  assert.equal(attempt.lastAttemptAtMs, observed.nowMs);
  const reloaded = readRecoveryRecord(JSON.parse(JSON.stringify(attempt)), 'running');
  assert.throws(() => start(reloaded), /not eligible/);
  assert.throws(() => finishRecoveryAttempt(reloaded, reloaded.revision, 'unknown'), /unverified/);
  const done = finishRecoveryAttempt(reloaded, reloaded.revision, 'running');
  assert.equal(done.pending, false);
  assert.equal(done.attempts, 1);
  assert.throws(() => start(done), /not eligible/);
});

test('manual stop wins and late completion cannot overwrite a newer revision', () => {
  const attempt = start(enabled());
  const stopped = recordStopIntent(attempt, attempt.revision);
  assert.equal(stopped.desired, 'stopped');
  assert.equal(stopped.pending, true);
  assert.throws(() => finishRecoveryAttempt(stopped, attempt.revision, 'running'), /changed/);
  assert.throws(() => finishRecoveryAttempt(stopped, stopped.revision, 'running'), /unverified/);
  const settled = finishRecoveryAttempt(stopped, stopped.revision, 'stopped');
  assert.equal(settled.desired, 'stopped');
  assert.throws(() => start(settled, { ...observed, nowMs: 100000 }), /not eligible/);
});

test('successful automatic starts do not silently reset the bounded recovery budget', () => {
  let r = enabled();
  for (let i = 0; i < 3; i++) {
    r = start(r, { ...observed, nowMs: observed.nowMs + i * policy.cooldownMs });
    r = finishRecoveryAttempt(r, r.revision, 'running');
  }
  assert.equal(r.attempts, 3);
  assert.throws(() => start(r, { ...observed, nowMs: 500000 }), /not eligible/);
});

test('only explicit verified manual start opens a new retry budget', () => {
  const attempt = start(enabled());
  const stopped = recordStopIntent(attempt, attempt.revision);
  const resumed = recordManualRunning(stopped, stopped.revision);
  assert.equal(resumed.desired, 'running');
  assert.equal(resumed.attempts, 0);
  assert.equal(resumed.lastAttemptAtMs, null);
  assert.equal(resumed.pending, false);
  assert.equal(resumed.restartOnCrash, true);
  assert.throws(() => recordManualRunning(stopped, attempt.revision), /changed/);
});

test('verified boot identity distinguishes device reboot from same-boot process loss', () => {
  const first = '12345678-1234-1234-1234-123456789abc';
  const second = '12345678-1234-1234-1234-123456789abd';
  const initial = enabled();
  assert.equal(classifyRecoveryCause(initial, first), 'unknown');
  const running = recordManualRunning(initial, initial.revision, first);
  const loaded = readRecoveryRecord(JSON.parse(JSON.stringify(running)), 'stopped');
  assert.equal(classifyRecoveryCause(loaded, first), 'crash');
  assert.equal(classifyRecoveryCause(loaded, second), 'boot');
  assert.equal(classifyRecoveryCause(loaded, null), 'unknown');
  assert.throws(() => readRecoveryRecord({ ...loaded, bootId: 'invalid' }, 'running'));
  assert.throws(() => readRecoveryRecord({ ...loaded, extra: true }, 'running'));
  const stopped = recordStopIntent(loaded, loaded.revision);
  assert.equal(stopped.bootId, first);
  assert.equal(recordManualRunning(stopped, stopped.revision).bootId, undefined);
  const attempt = start({ ...loaded, restoreOnBoot: true }, { ...observed, cause: 'boot' });
  assert.equal(attempt.bootId, first);
  const settled = finishRecoveryAttempt(attempt, attempt.revision, 'running', second);
  assert.equal(settled.bootId, second);
  assert.equal(settled.attempts, 1);
});

test('settings are revision checked and cannot start, reset or settle a recovery', () => {
  const stopped = readRecoveryRecord(undefined, 'stopped');
  const input = { expectedRevision: 0, restoreOnBoot: true, restartOnCrash: true };
  const opted = updateRecoverySettings(stopped, input);
  assert.equal(opted.desired, 'stopped');
  assert.equal(opted.revision, 1);
  assert.equal(opted.restoreOnBoot, true);
  assert.equal(opted.restartOnCrash, true);
  assert.throws(() => start(opted), /not eligible/);
  assert.throws(() => updateRecoverySettings(opted, input), /changed/);
  assert.throws(() => updateRecoverySettings(stopped, { ...input, desired: 'running' }));
  assert.throws(() => updateRecoverySettings(stopped, { ...input, restoreOnBoot: 'true' }));
  const pending = start(enabled());
  const changed = updateRecoverySettings(pending, {
    expectedRevision: pending.revision,
    restoreOnBoot: true,
    restartOnCrash: false,
  });
  assert.equal(changed.pending, true);
  assert.equal(changed.attempts, pending.attempts);
  assert.equal(changed.lastAttemptAtMs, pending.lastAttemptAtMs);
  assert.equal(changed.desired, pending.desired);
  assert.equal(recoverySettingsView(changed).revision, changed.revision);
  assert.equal('bootId' in recoverySettingsView(changed), false);
});
