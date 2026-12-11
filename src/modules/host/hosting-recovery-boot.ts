import { readFileSync } from 'node:fs';
import {
  recordManualRunning,
  validBootId,
  type RecoveryRecord,
} from '../../shared/hosting-recovery-record.ts';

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
