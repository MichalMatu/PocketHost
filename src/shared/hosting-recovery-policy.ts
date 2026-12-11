import {
  evaluateHealthPolicy,
  type HealthDecision,
  type HealthObservation,
  type HealthPolicy,
} from './hosting-health-policy.ts';

/** Common persisted intent, independent of the runtime's observed process state. */
export type RecoveryIntent = {
  desired: 'running' | 'stopped';
  restoreOnBoot: boolean;
  restartOnCrash: boolean;
};

/** Legacy state never implicitly opts a project into automatic execution. */
export function recoveryDefaults(desired: RecoveryIntent['desired']): RecoveryIntent {
  return { desired, restoreOnBoot: false, restartOnCrash: false };
}

export type RecoveryObservation = Omit<HealthObservation, 'desired'> & {
  /** Adapters must establish the cause; a panel restart alone is not a device boot. */
  cause: 'boot' | 'crash' | 'unknown';
  releaseVerified: boolean;
  stoppedVerified: boolean;
  operationPending: boolean;
};

/** Pure decision only. An adapter must re-attest evidence under its lifecycle lock. */
export function evaluateRecoveryPolicy(
  policy: HealthPolicy,
  intent: RecoveryIntent,
  observation: RecoveryObservation,
): HealthDecision {
  const decision = evaluateHealthPolicy(policy, { ...observation, desired: intent.desired });
  const blocked = (reason: string): HealthDecision => ({
    action: 'blocked',
    reason,
    nextEligibleAtMs: null,
  });
  const disabled = (reason: string): HealthDecision => ({
    action: 'none',
    reason,
    nextEligibleAtMs: null,
  });

  if (intent.desired !== 'running' || observation.manuallyDisabled) return decision;
  if (observation.operationPending !== false) return blocked('lifecycle-operation-pending');
  if (observation.observed !== 'stopped' || !observation.owned) return decision;
  if (observation.cause === 'boot') {
    if (intent.restoreOnBoot !== true) return disabled('boot-restore-disabled');
  } else if (observation.cause === 'crash') {
    if (intent.restartOnCrash !== true) return disabled('crash-restart-disabled');
  } else {
    return blocked('recovery-cause-unverified');
  }
  if (observation.releaseVerified !== true) return blocked('release-unverified');
  if (observation.stoppedVerified !== true) return blocked('stop-evidence-unverified');
  return decision;
}
