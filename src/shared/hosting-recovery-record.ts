import {
  evaluateRecoveryPolicy,
  recoveryDefaults,
  type RecoveryIntent,
  type RecoveryObservation,
} from './hosting-recovery-policy.ts';
import type { HealthPolicy } from './hosting-health-policy.ts';

/** Embedded in the existing owned runtime record, not a second registry. */
export type RecoveryRecord = RecoveryIntent & {
  schema: 1;
  revision: number;
  attempts: number;
  lastAttemptAtMs: number | null;
  pending: boolean;
  bootId?: string;
};

export function validBootId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}

/** Only a verified previous running session and current boot identity establish cause. */
export function classifyRecoveryCause(
  record: RecoveryRecord,
  currentBootId: string | null,
): RecoveryObservation['cause'] {
  if (!validBootId(record.bootId) || !validBootId(currentBootId)) return 'unknown';
  return record.bootId === currentBootId ? 'crash' : 'boot';
}

export function readRecoveryRecord(
  raw: unknown,
  legacyDesired: RecoveryIntent['desired'],
): RecoveryRecord {
  if (raw === undefined)
    return {
      ...recoveryDefaults(legacyDesired),
      schema: 1,
      revision: 0,
      attempts: 0,
      lastAttemptAtMs: null,
      pending: false,
    };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Invalid recovery record');
  const r = raw as RecoveryRecord;
  if (
    Object.keys(r).length !== ('bootId' in r ? 9 : 8) ||
    ('bootId' in r && !validBootId(r.bootId)) ||
    r.schema !== 1 ||
    !['running', 'stopped'].includes(r.desired) ||
    typeof r.restoreOnBoot !== 'boolean' ||
    typeof r.restartOnCrash !== 'boolean' ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 1 ||
    r.revision >= Number.MAX_SAFE_INTEGER ||
    !Number.isSafeInteger(r.attempts) ||
    r.attempts < 0 ||
    r.attempts > 10 ||
    (r.lastAttemptAtMs !== null &&
      (!Number.isSafeInteger(r.lastAttemptAtMs) || r.lastAttemptAtMs < 0)) ||
    typeof r.pending !== 'boolean' ||
    (r.attempts === 0) !== (r.lastAttemptAtMs === null) ||
    (r.pending && r.attempts === 0)
  )
    throw new Error('Invalid recovery record');
  return { ...r };
}

function next(record: RecoveryRecord, expectedRevision: number): RecoveryRecord {
  if (record.revision !== expectedRevision || record.revision >= Number.MAX_SAFE_INTEGER - 1)
    throw new Error('Recovery record changed');
  return { ...record, revision: record.revision + 1 };
}

/** Call under the runtime's existing lock, persisting before a manual stop signal. */
export function recordStopIntent(record: RecoveryRecord, expectedRevision: number): RecoveryRecord {
  return { ...next(record, expectedRevision), desired: 'stopped' };
}

/** Explicit manual start with verified readiness opens a fresh recovery budget. */
export function recordManualRunning(
  record: RecoveryRecord,
  expectedRevision: number,
  bootId: string | null = null,
): RecoveryRecord {
  const updated = next(record, expectedRevision);
  if (bootId !== null && !validBootId(bootId)) throw new Error('Invalid boot identity');
  delete updated.bootId;
  return {
    ...updated,
    ...(bootId === null ? {} : { bootId }),
    desired: 'running',
    attempts: 0,
    lastAttemptAtMs: null,
    pending: false,
  };
}

/** A start attempt must be durable before the adapter launches anything. */
export function recordRecoveryAttempt(
  record: RecoveryRecord,
  expectedRevision: number,
  policy: HealthPolicy,
  observation: Omit<RecoveryObservation, 'attempts' | 'lastAttemptAtMs'>,
): RecoveryRecord {
  const updated = next(record, expectedRevision);
  const decision = evaluateRecoveryPolicy(policy, record, {
    ...observation,
    attempts: record.attempts,
    lastAttemptAtMs: record.lastAttemptAtMs,
    operationPending: record.pending || observation.operationPending,
  });
  if (decision.action !== 'start') throw new Error('Recovery attempt not eligible');
  return {
    ...updated,
    attempts: record.attempts + 1,
    lastAttemptAtMs: observation.nowMs,
    pending: true,
  };
}

/** Only an independently verified terminal observation may clear an attempt.
 * An uncertain outcome stays pending. Automatic success does not reset the budget.
 */
export function finishRecoveryAttempt(
  record: RecoveryRecord,
  expectedRevision: number,
  outcome: 'running' | 'stopped' | 'unknown',
  bootId: string | null = null,
): RecoveryRecord {
  const updated = next(record, expectedRevision);
  if (
    !record.pending ||
    (outcome !== 'running' && outcome !== 'stopped') ||
    (record.desired === 'stopped' && outcome === 'running')
  )
    throw new Error('Recovery outcome unverified');
  if (outcome === 'running') {
    if (bootId !== null && !validBootId(bootId)) throw new Error('Invalid boot identity');
    delete updated.bootId;
    if (bootId !== null) updated.bootId = bootId;
  }
  return { ...updated, pending: false };
}

/** Owner setting changes do not grant run intent, clear pending work or refill retries. */
export function updateRecoverySettings(record: RecoveryRecord, input: unknown): RecoveryRecord {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).sort().join(',') !== 'expectedRevision,restartOnCrash,restoreOnBoot'
  )
    throw new RangeError('Invalid recovery settings');
  const value = input as Record<string, unknown>;
  if (
    typeof value.expectedRevision !== 'number' ||
    typeof value.restoreOnBoot !== 'boolean' ||
    typeof value.restartOnCrash !== 'boolean'
  )
    throw new RangeError('Invalid recovery settings');
  return {
    ...next(record, value.expectedRevision),
    restoreOnBoot: value.restoreOnBoot,
    restartOnCrash: value.restartOnCrash,
  };
}

export function recoverySettingsView(record: RecoveryRecord) {
  const { desired, restoreOnBoot, restartOnCrash, revision, attempts, pending, lastAttemptAtMs } =
    record;
  return { desired, restoreOnBoot, restartOnCrash, revision, attempts, pending, lastAttemptAtMs };
}
