import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateRecoveryPolicy,
  recoveryDefaults,
} from '../../src/shared/hosting-recovery-policy.ts';

const policy = { readinessTimeoutMs: 10000, cooldownMs: 30000, maxAttempts: 3 };
const intent = { desired: 'running', restoreOnBoot: true, restartOnCrash: true };
const observed = {
  observed: 'stopped',
  ready: null,
  requestedAtMs: null,
  lastAttemptAtMs: null,
  attempts: 0,
  nowMs: 50000,
  owned: true,
  manuallyDisabled: false,
  cause: 'boot',
  releaseVerified: true,
  stoppedVerified: true,
  operationPending: false,
};
const decide = (i = intent, o = {}) => evaluateRecoveryPolicy(policy, i, { ...observed, ...o });

test('legacy defaults preserve intent without opting into automatic execution', () => {
  for (const desired of ['running', 'stopped']) {
    assert.deepEqual(recoveryDefaults(desired), {
      desired,
      restoreOnBoot: false,
      restartOnCrash: false,
    });
    assert.equal(decide(recoveryDefaults(desired)).action, 'none');
    assert.equal(decide(recoveryDefaults(desired), { cause: 'crash' }).action, 'none');
  }
});

test('boot restoration and crash recovery are separately enabled', () => {
  const bootOnly = { ...intent, restartOnCrash: false };
  const crashOnly = { ...intent, restoreOnBoot: false };
  assert.equal(decide(bootOnly).action, 'start');
  assert.equal(decide(bootOnly, { cause: 'crash' }).reason, 'crash-restart-disabled');
  assert.equal(decide(crashOnly).reason, 'boot-restore-disabled');
  assert.equal(decide(crashOnly, { cause: 'crash' }).action, 'start');
});

test('manual stop, pending operation and ambiguous identity prohibit automatic start', () => {
  assert.equal(decide({ ...intent, desired: 'stopped' }).reason, 'manual-stop-wins');
  assert.equal(decide(intent, { manuallyDisabled: true }).reason, 'manual-stop-wins');
  for (const [changes, reason] of [
    [{ cause: 'unknown' }, 'recovery-cause-unverified'],
    [{ owned: false }, 'ownership-unverified'],
    [{ observed: 'unknown' }, 'observed-state-unknown'],
    [{ releaseVerified: false }, 'release-unverified'],
    [{ stoppedVerified: false }, 'stop-evidence-unverified'],
    [{ operationPending: true }, 'lifecycle-operation-pending'],
  ]) {
    assert.equal(decide(intent, changes).action, 'blocked');
    assert.equal(decide(intent, changes).reason, reason);
  }
});

test('healthy processes survive a panel restart and are never restarted by this policy', () => {
  for (const cause of ['boot', 'crash', 'unknown']) {
    assert.equal(decide(intent, { observed: 'running', ready: true, cause }).action, 'none');
    assert.equal(decide(intent, { observed: 'running', ready: null, cause }).action, 'probe');
  }
  assert.equal(decide(intent, { observed: 'running', ready: false }).action, 'timeout');
});

test('existing cooldown, readiness and retry limits remain enforced', () => {
  assert.deepEqual(decide(intent, { attempts: 1, lastAttemptAtMs: 30000 }), {
    action: 'none',
    reason: 'cooldown',
    nextEligibleAtMs: 60000,
  });
  assert.equal(decide(intent, { attempts: 3 }).reason, 'retry-budget-exhausted');
  assert.throws(() => decide(intent, { lastAttemptAtMs: 60000 }), /Invalid/);
});
