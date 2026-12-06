import { createHash } from 'node:crypto';
import { NodeProjectDataSnapshots } from './node-project-data-snapshot.ts';
import { NodeProjectHost } from './node-project-host.ts';

export type MigrationSelection = {
  projectId: string;
  release: string;
  snapshot: string;
};

/**
 * Bind an explicitly selected immutable release to verified detached data.
 * This is a read-only input proof, not an atomic capture, archive or restore.
 * Callers must re-attest the same proof when assembling an export.
 */
export type MigrationRoots = { projects: string; data: string; snapshots: string };

export function prepareNodeMigration(
  roots: MigrationRoots,
  selection: MigrationSelection,
) {
  const { projectId, release, snapshot } = selection;
  const snapshots = new NodeProjectDataSnapshots(roots.projects, roots.data, roots.snapshots);
  const projects = new NodeProjectHost(roots.projects);
  const sourceProof = () => {
    const { project, source } = projects.release(projectId, release);
    return {
      release,
      name: project.name,
      sha256: createHash('sha256').update(JSON.stringify(source)).digest('hex'),
    };
  };
  const source = sourceProof();
  const data = snapshots.migrationProof(projectId, snapshot);
  if (JSON.stringify(sourceProof()) !== JSON.stringify(source)) {
    throw new Error('Node release changed during migration verification');
  }
  return {
    version: 1 as const,
    projectId,
    source,
    data,
    consistency: 'independently-verified' as const,
    status: 'inputs-verified' as const,
  };
}
