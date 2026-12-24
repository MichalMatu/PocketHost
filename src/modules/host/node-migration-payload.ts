import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NodeProjectDataSnapshots } from './node-project-data-snapshot.ts';
import { NodeProjectHost } from './node-project-host.ts';
import {
  prepareNodeMigration,
  type MigrationRoots,
  type MigrationSelection,
} from './node-project-migration.ts';

type MigrationProof = ReturnType<typeof prepareNodeMigration>;

/**
 * A short-lived plaintext payload for the existing encrypted Restic export flow.
 * Never return a published path or write to a live project/data root.
 */
export async function withNodeMigrationPayload<T>(
  roots: MigrationRoots,
  selection: MigrationSelection,
  stagingRoot: string,
  consume: (payload: string, proof: MigrationProof) => Promise<T>,
): Promise<T> {
  const stat = lstatSync(stagingRoot);
  if (
    !path.isAbsolute(stagingRoot) ||
    realpathSync(stagingRoot) !== stagingRoot ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0 ||
    Object.values(roots).some(
      (root) =>
        root === stagingRoot ||
        root.startsWith(stagingRoot + path.sep) ||
        stagingRoot.startsWith(root + path.sep),
    )
  ) {
    throw new Error('Unverified independent migration staging root');
  }
  const proof = prepareNodeMigration(roots, selection);
  const projects = new NodeProjectHost(roots.projects);
  const snapshots = new NodeProjectDataSnapshots(roots.projects, roots.data, roots.snapshots);
  const source = projects.release(selection.projectId, selection.release).source;
  const serialized = JSON.stringify(source);
  if (createHash('sha256').update(serialized).digest('hex') !== proof.source.sha256) {
    throw new Error('Selected migration source proof changed');
  }
  const payload = mkdtempSync(path.join(stagingRoot, 'migration-'));
  try {
    const dataManifest = snapshots.stageMigrationData(
      selection.projectId,
      selection.snapshot,
      proof.data.sha256,
      path.join(payload, 'data'),
    );
    for (const [name, content] of [
      ['source.json', serialized],
      ['data-manifest.json', dataManifest],
      ['migration.json', JSON.stringify(proof)],
    ]) {
      writeFileSync(path.join(payload, name!), content!, { flag: 'wx', mode: 0o600 });
    }
    return await consume(payload, proof);
  } finally {
    rmSync(payload, { recursive: true, force: true });
  }
}
