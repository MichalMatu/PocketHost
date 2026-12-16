import path from 'node:path';
import { createHash } from 'node:crypto';
import { readdirSync, renameSync } from 'node:fs';
import { absent } from './node-runit-storage.ts';
import { privateRoot, scanDeletionScopes, removeReviewedEntry } from './hosting-deletion-tree.ts';

const RELEASE = /^r-[a-f0-9]{32}$/;

type Selection = {
  kind: 'node' | 'python';
  folder: string;
  release: string;
  protectedReleases: readonly (string | null)[];
  revision: string;
};

/** The runtime owner supplies exact verified state and holds its lifecycle lock
 * for writes. This layer touches only one immutable release directory. */
function plan(selection: Selection) {
  const { kind, folder, release, protectedReleases, revision } = selection;
  if (!RELEASE.test(release)) throw new RangeError('Invalid release identity');
  if (protectedReleases.includes(release)) throw new Error('Protected release cannot be removed');
  privateRoot(folder);
  const releases = path.join(folder, 'releases');
  const parent = privateRoot(releases);
  const ids = readdirSync(releases).sort();
  if (
    ids.length > 12 ||
    ids.some((id) => !RELEASE.test(id)) ||
    !ids.includes(release) ||
    protectedReleases.some((id) => id !== null && !ids.includes(id))
  )
    throw new Error('Release inventory requires reconciliation');
  for (const id of ids) {
    if (privateRoot(path.join(releases, id)).dev !== parent.dev)
      throw new Error('Foreign release directory');
  }
  const target = path.join(releases, release);
  const hash = createHash('sha256').update(
    JSON.stringify([kind, folder, release, protectedReleases, revision, ids]),
  );
  const { proofEntries, count, bytes } = scanDeletionScopes(
    [{ label: 'release', folder: target }],
    kind,
    'draft',
    hash,
  );
  return {
    target,
    releases,
    proofEntries,
    summary: { release, revision: hash.digest('hex'), entries: count, bytes },
  };
}

export function reviewReleasePrune(selection: Selection) {
  return plan(selection).summary;
}

/** Re-review under the runtime owner's locks. Incomplete cleanup is fenced by
 * a non-release quarantine entry; never retry or recursively remove it. */
export function deleteReviewedRelease(selection: Selection, expectedRevision: string) {
  const { target, releases, proofEntries, summary } = plan(selection);
  if (summary.revision !== expectedRevision) throw new Error('Release deletion revision changed');
  const quarantine = path.join(releases, '.prune-' + selection.release);
  if (!absent(quarantine)) throw new Error('Release deletion requires reconciliation');
  const before = privateRoot(target);
  const rootProof = proofEntries[0]!.stat;
  if (
    before.dev !== rootProof.dev ||
    before.ino !== rootProof.ino ||
    before.mtimeMs !== rootProof.mtimeMs ||
    before.ctimeMs !== rootProof.ctimeMs
  )
    throw new Error('Release deletion source changed');
  renameSync(target, quarantine);
  const moved = privateRoot(quarantine);
  if (!absent(target) || moved.dev !== before.dev || moved.ino !== before.ino)
    throw new Error('Release deletion quarantine unconfirmed');
  for (const item of proofEntries.reverse()) {
    removeReviewedEntry(quarantine + item.absolute.slice(target.length), item.stat, item.link);
  }
  if (!absent(quarantine) || !absent(target)) throw new Error('Release deletion unconfirmed');
  return { deleted: selection.release, revision: expectedRevision };
}
