import { statfsSync } from 'node:fs';

/** Existing Node artifact staging reserve, shared across verified release writers.
 * This is a point-in-time disk preflight, not a reservation or concurrency promise.
 */
const STAGING_RESERVE = 64n * 1024n * 1024n;

export function requireHostingStageHeadroom(folder: string, payloadBytes: number, label: string) {
  if (!Number.isSafeInteger(payloadBytes) || payloadBytes < 0)
    throw new RangeError('Invalid hosting staging size');
  const { bsize, blocks, bavail } = statfsSync(folder, { bigint: true });
  if (
    bsize <= 0n ||
    blocks < 0n ||
    bavail < 0n ||
    bavail > blocks ||
    bavail * bsize < BigInt(payloadBytes) + STAGING_RESERVE
  )
    throw new RangeError(label + ' disk headroom unavailable');
}
