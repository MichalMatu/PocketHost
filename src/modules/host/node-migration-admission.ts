import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NodeProjectDataSnapshots } from './node-project-data-snapshot.ts';
import { NodeProjectHost } from './node-project-host.ts';
import { checkedDirectory, privateText } from './node-runit-storage.ts';

const PROJECT = /^node-[a-f0-9]{32}$/;
const RELEASE = /^r-[a-f0-9]{32}$/;
const SNAPSHOT = /^snapshot-[a-f0-9]{32}$/;
const ID = /^[a-f0-9]{64}$/;

function object(value: unknown, keys: string): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== keys
  ) {
    throw new Error('Invalid migration payload metadata');
  }
  return value as Record<string, unknown>;
}

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function validId(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}

/** Internal consumer of a bounded, private Restic restore job; never accepts a live root. */
export function admitRestoredMigrationPayload(job: string, payload: string) {
  checkedDirectory(job);
  checkedDirectory(path.join(job, 'restored'));
  checkedDirectory(payload);
  if (
    path.dirname(payload) !== path.join(job, 'restored') ||
    !/^migration-[A-Za-z0-9]{6}$/.test(path.basename(payload)) ||
    readdirSync(job).join(',') !== 'restored' ||
    readdirSync(path.join(job, 'restored')).join(',') !== path.basename(payload) ||
    readdirSync(payload).sort().join(',') !== 'data,data-manifest.json,migration.json,source.json'
  ) {
    throw new Error('Unexpected isolated migration payload layout');
  }
  const proof = object(
    JSON.parse(privateText(path.join(payload, 'migration.json'), 16384)),
    'consistency,data,projectId,source,status,version',
  );
  const sourceProof = object(proof.source, 'name,release,sha256');
  const dataProof = object(
    proof.data,
    'bytes,createdAt,directories,files,sha256,snapshot,sqlite',
  );
  if (
    proof.version !== 1 ||
    proof.consistency !== 'independently-verified' ||
    proof.status !== 'inputs-verified' ||
    !validId(proof.projectId, PROJECT) ||
    !validId(sourceProof.release, RELEASE) ||
    !validId(sourceProof.sha256, ID) ||
    !validId(dataProof.snapshot, SNAPSHOT) ||
    !validId(dataProof.sha256, ID) ||
    dataProof.sqlite !== 'standalone-images-checked'
  ) {
    throw new Error('Invalid migration input proof');
  }
  const sourceText = privateText(path.join(payload, 'source.json'), 3 * 1024 * 1024);
  const manifestText = privateText(path.join(payload, 'data-manifest.json'), 64 * 1024);
  if (hash(sourceText) !== sourceProof.sha256 || hash(manifestText) !== dataProof.sha256) {
    throw new Error('Migration payload digest mismatch');
  }
  const source: unknown = JSON.parse(sourceText);
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    throw new Error('Invalid migration source envelope');
  }
  const envelope = source as Record<string, unknown>;
  if (
    typeof envelope.manifest !== 'string' ||
    typeof envelope.lock !== 'string' ||
    typeof envelope.server !== 'string' ||
    Object.keys(envelope).some(
      (key) => !['manifest', 'lock', 'server', 'extraFiles', 'assetFiles'].includes(key),
    )
  ) {
    throw new Error('Invalid migration source envelope');
  }
  const manifest = object(
    JSON.parse(manifestText),
    'createdAt,directories,files,projectId,schema',
  );
  if (
    manifest.schema !== 2 ||
    manifest.projectId !== proof.projectId ||
    manifest.createdAt !== dataProof.createdAt
  ) {
    throw new Error('Migration data identity mismatch');
  }
  const oldData = path.join(payload, 'data');
  checkedDirectory(oldData);
  checkedDirectory(path.join(oldData, proof.projectId));
  if (readdirSync(oldData).join(',') !== proof.projectId) {
    throw new Error('Unexpected migration data identity');
  }

  const projectsRoot = path.join(job, 'projects');
  const dataRoot = path.join(job, 'data');
  const snapshotRoot = path.join(job, 'snapshots');
  const projects = new NodeProjectHost(projectsRoot);
  const project = projects.create(sourceProof.name);
  const staged = projects.stage(project.id, {
    packageJson: JSON.parse(envelope.manifest),
    packageLock: JSON.parse(envelope.lock),
    serverSource: envelope.server,
    ...(envelope.extraFiles === undefined ? {} : { extraFiles: envelope.extraFiles }),
    ...(envelope.assetFiles === undefined ? {} : { assetFiles: envelope.assetFiles }),
  });
  const release = staged.project.candidateRelease;
  if (
    !release ||
    hash(JSON.stringify(projects.release(project.id, release).source)) !== sourceProof.sha256
  ) {
    throw new Error('Recovered Node source differs from selected release');
  }

  // Remap only the identity, not any file digest or inventory. Reuse snapshot validation.
  mkdirSync(snapshotRoot, { mode: 0o700 });
  const snapshotFolder = path.join(snapshotRoot, dataProof.snapshot);
  mkdirSync(snapshotFolder, { mode: 0o700 });
  const detached = path.join(snapshotFolder, 'data');
  mkdirSync(detached, { mode: 0o700 });
  renameSync(path.join(oldData, proof.projectId), path.join(detached, project.id));
  writeFileSync(
    path.join(snapshotFolder, 'manifest.json'),
    JSON.stringify({ ...manifest, projectId: project.id }),
    { flag: 'wx', mode: 0o600 },
  );
  const snapshots = new NodeProjectDataSnapshots(projectsRoot, dataRoot, snapshotRoot);
  const verified = snapshots.migrationProof(project.id, dataProof.snapshot);
  if (
    verified.createdAt !== dataProof.createdAt ||
    verified.files !== dataProof.files ||
    verified.bytes !== dataProof.bytes ||
    verified.directories !== dataProof.directories
  ) {
    throw new Error('Recovered Node data differs from selected snapshot');
  }
  const restored = snapshots.restoreToStaging(project.id, dataProof.snapshot, true);
  renameSync(restored.restoredTo, dataRoot);
  return {
    projectId: project.id,
    originalProjectId: proof.projectId,
    release,
    snapshot: dataProof.snapshot,
    sourceSha256: sourceProof.sha256,
    files: verified.files,
    bytes: verified.bytes,
    directories: verified.directories,
    consistency: 'independently-verified' as const,
    runtime: 'not-provisioned' as const,
  };
}
