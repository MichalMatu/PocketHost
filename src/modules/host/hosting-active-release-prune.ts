import path from 'node:path';
import { closeSync, openSync } from 'node:fs';
import { absent } from './node-runit-storage.ts';
import { acquireStandaloneLifecycleLock, releaseRecoveryLock } from './termux-file-attestation.ts';
import { inspectActiveDraftForDeletion } from './hosting-draft-restore.ts';
import { NodeProjectHost } from './node-project-host.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { reviewReleasePrune, deleteReviewedRelease } from './hosting-release-prune.ts';

type Context = Parameters<typeof inspectActiveDraftForDeletion>[0];
type StoppedProof = {
  revision: string;
  activeRelease: string | null;
  candidateRelease: string | null;
  lastGoodRelease: string | null;
  previousGoodRelease: string | null;
};
export type AttestStopped = (id: string) => Promise<StoppedProof>;

/** Reuse the same root and registry exclusion as project retirement.
 * The stopped preflight must run before any release directory is moved. */
export async function activeReleasePrune(
  context: Context,
  attestStopped: AttestStopped | undefined,
  id: string,
  release: string,
  expectedRevision?: string,
) {
  const { root, kind, registerFile } = context;
  if (!new RegExp('^' + kind + '-[a-f0-9]{32}$').test(id) || !/^r-[a-f0-9]{32}$/.test(release))
    throw new RangeError('Invalid release prune identity');
  const lock = path.join(root, '.node-ports.lock');
  const unlock =
    kind === 'python'
      ? acquireStandaloneLifecycleLock(path.join(root, '.pockethost-python.json'))
      : (() => {
          const fd = openSync(lock, 'wx', 0o600);
          return () => {
            try {
              releaseRecoveryLock(fd, lock);
            } finally {
              closeSync(fd);
            }
          };
        })();
  try {
    const registryUnlock = acquireStandaloneLifecycleLock(registerFile);
    try {
      const folder = path.join(root, id);
      const marker = path.join(folder, '.pockethost-' + kind + '-runtime.json');
      const proof = absent(marker)
        ? inspectActiveDraftForDeletion(context, id)
        : await attestStopped?.(id);
      if (!proof) throw new Error('Stopped release admission unavailable');
      const project =
        kind === 'node'
          ? new NodeProjectHost(root).inspect(id)
          : new PythonProjectHost(root).inspect(id);
      const protectedReleases = [
        project.candidateRelease,
        ...('previousCandidate' in project ? [project.previousCandidate] : []),
        ...('activeRelease' in proof
          ? [proof.activeRelease, proof.lastGoodRelease, proof.previousGoodRelease]
          : []),
      ];
      const selection = { kind, folder, release, protectedReleases, revision: proof.revision };
      return expectedRevision === undefined
        ? reviewReleasePrune(selection)
        : deleteReviewedRelease(selection, expectedRevision);
    } finally {
      registryUnlock();
    }
  } finally {
    unlock();
  }
}
