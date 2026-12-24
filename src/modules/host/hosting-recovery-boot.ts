import { readFileSync } from 'node:fs';
import {
  classifyRecoveryCause,
  finishRecoveryAttempt,
  recordManualRunning,
  recordRecoveryAttempt,
  validBootId,
  type RecoveryRecord,
} from '../../shared/hosting-recovery-record.ts';

import { evaluateRecoveryPolicy } from '../../shared/hosting-recovery-policy.ts';

const policy = { readinessTimeoutMs: 90000, cooldownMs: 30000, maxAttempts: 3 };

/** Android permits this read on A8. Never guess from wall clock or panel uptime. */
export function readHostingBootId(): string | null {
  try {
    const value = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    return validBootId(value) ? value : null;
  } catch {
    return null;
  }
}

export function recordVerifiedRunning(record: RecoveryRecord): RecoveryRecord {
  return recordManualRunning(record, record.revision, readHostingBootId());
}

/** Caller holds the lifecycle lock and has verified exact release and stop evidence. */
export function prepareVerifiedRecovery(record: RecoveryRecord): RecoveryRecord | null {
  const observation = {
    cause: classifyRecoveryCause(record, readHostingBootId()),
    observed: 'stopped' as const,
    ready: null,
    requestedAtMs: null,
    nowMs: Date.now(),
    owned: true,
    manuallyDisabled: false,
    releaseVerified: true,
    stoppedVerified: true,
    operationPending: record.pending,
  };
  if (
    evaluateRecoveryPolicy(policy, record, {
      ...observation,
      attempts: record.attempts,
      lastAttemptAtMs: record.lastAttemptAtMs,
    }).action !== 'start'
  )
    return null;
  return recordRecoveryAttempt(record, record.revision, policy, observation);
}

export function recordRecoveredRunning(record: RecoveryRecord): RecoveryRecord {
  return finishRecoveryAttempt(record, record.revision, 'running', readHostingBootId());
}
