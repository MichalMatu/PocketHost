import { NODE_ENTRY_SOURCE_BYTES as ENTRY_BYTES } from '../../shared/node-source-capacity.ts';
import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomicReplacement } from './atomic-replacement.ts';
import { inspectHostingCatalog } from './hosting-catalog-inventory.ts';
import { requireHostingStageHeadroom } from './hosting-staging-headroom.ts';
import {
  copyAttestedSourceFile,
  verifyAttestedSourceFile,
  type VerifiedSourceArtifact,
} from './hosting-source-artifact.ts';
import {
  planNodeDependencies,
  type NodeDependencyPlan,
} from '../../shared/node-dependency-plan.ts';
import {
  RELEASE,
  RELEASE_PROOF,
  EXTRA_MANIFEST,
  ASSET_MANIFEST,
  ARTIFACT_MANIFEST,
  ownedDirectory,
  privateFile,
  privateBytes,
  digest,
  cleanSource,
  decodeNodeAsset,
  reviewedArtifactEntrypoint,
  canonicalArtifactFiles,
  inspectArtifactPayload,
  readCompactNodeRelease,
  readVerifiedNodeRelease,
} from './node-release-source.ts';

export {
  NODE_ARTIFACT_BUDGET,
  validNodeExtraPath,
  validNodeAssetPath,
  decodeNodeAsset,
  readVerifiedNodeRelease,
} from './node-release-source.ts';
export type { NodeSourceInput } from './node-release-source.ts';

const PROJECT = /^node-[a-f0-9]{32}$/;
const MAX_PROJECTS = HOSTING_INSTALLED_LIMIT;
const MAX_RELEASES = 12;
const MARKER = '.pockethost-node.json';
interface NodeProjectRecord {
  schema: 1;
  owner: 'pockethost-node';
  id: string;
  name: string;
  createdAt: string;
  candidateRelease: string | null;
  previousCandidate: string | null;
  history: { at: string; action: 'stage' | 'restore-candidate'; from: string | null; to: string }[];
}
export interface NodeProjectSummary {
  id: string;
  name: string;
  kind: 'node';
  state: 'created' | 'source-staged';
  runtime: 'not-provisioned';
  activeRelease: null;
  candidateRelease: string | null;
  previousCandidate: string | null;
  deploymentCount: number;
  createdAt: string;
}
export interface NodeCandidateRelease {
  id: string;
  active: false;
  candidate: boolean;
  previousCandidate: boolean;
  dependencyPlan: NodeDependencyPlan;
  sourceIntegrity: 'verified' | 'legacy-needs-restaging';
}

function identifier(): string {
  return randomUUID().replaceAll('-', '');
}
function writeAtomic(folder: string, filename: string, value: string): void {
  ownedDirectory(folder);
  if (existsSync(path.join(folder, filename))) privateFile(path.join(folder, filename));
  const staging = path.join(folder, '.' + identifier() + '.tmp');
  writeAtomicReplacement(staging, path.join(folder, filename), value, { flush: true });
}
function safeName(name: unknown): string {
  if (typeof name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,59}$/u.test(name.trim())) {
    throw new RangeError('Invalid Node project name');
  }
  return name.trim();
}
export function validateMarker(raw: string, id: string): NodeProjectRecord {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid Node marker');
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).sort().join(',') !==
      'candidateRelease,createdAt,history,id,name,owner,previousCandidate,schema' ||
    v.schema !== 1 ||
    v.owner !== 'pockethost-node' ||
    v.id !== id ||
    typeof v.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(v.createdAt)) ||
    typeof v.name !== 'string' ||
    safeName(v.name) !== v.name ||
    (v.candidateRelease !== null &&
      (typeof v.candidateRelease !== 'string' || !RELEASE.test(v.candidateRelease))) ||
    (v.previousCandidate !== null &&
      (typeof v.previousCandidate !== 'string' || !RELEASE.test(v.previousCandidate))) ||
    !Array.isArray(v.history) ||
    v.history.length > 30
  ) {
    throw new Error('Unsafe Node project identity');
  }
  for (const h of v.history as unknown[]) {
    if (!h || typeof h !== 'object' || Array.isArray(h))
      throw new Error('Invalid Node release history');
    const e = h as Record<string, unknown>;
    if (
      Object.keys(e).sort().join(',') !== 'action,at,from,to' ||
      !['stage', 'restore-candidate'].includes(e.action as string) ||
      typeof e.at !== 'string' ||
      !Number.isFinite(Date.parse(e.at)) ||
      (e.from !== null && (typeof e.from !== 'string' || !RELEASE.test(e.from))) ||
      typeof e.to !== 'string' ||
      !RELEASE.test(e.to)
    ) {
      throw new Error('Invalid Node release history');
    }
  }
  return v as unknown as NodeProjectRecord;
}

/** Candidate source store only. Runit re-attests before execution. */
export class NodeProjectHost {
  private readonly root: string;
  constructor(root = path.join(os.homedir(), 'PocketHost-NodeProjects')) {
    this.root = root;
  }

  /** Same exclusive project root lock as runit lifecycle and scoped Restic. */
  private mutation<T>(action: () => T): T {
    ownedDirectory(this.root);
    const lock = path.join(this.root, '.node-ports.lock');
    const fd = openSync(lock, 'wx', 0o600);
    closeSync(fd);
    try {
      return action();
    } finally {
      rmSync(lock);
    }
  }

  private projectPath(id: string): string {
    if (!PROJECT.test(id)) throw new RangeError('Invalid Node project ID');
    const folder = path.join(this.root, id);
    ownedDirectory(this.root);
    ownedDirectory(folder);
    ownedDirectory(path.join(folder, 'releases'));
    return folder;
  }
  private record(id: string): NodeProjectRecord {
    const folder = this.projectPath(id);
    const record = validateMarker(privateFile(path.join(folder, MARKER), 64 * 1024), id);
    for (const release of [record.candidateRelease, record.previousCandidate]) {
      if (release) ownedDirectory(path.join(folder, 'releases', release));
    }
    return record;
  }
  private summary(record: NodeProjectRecord): NodeProjectSummary {
    return {
      id: record.id,
      name: record.name,
      kind: 'node',
      state: record.candidateRelease ? 'source-staged' : 'created',
      runtime: 'not-provisioned',
      activeRelease: null,
      candidateRelease: record.candidateRelease,
      previousCandidate: record.previousCandidate,
      deploymentCount: record.history.length,
      createdAt: record.createdAt,
    };
  }
  private ids(): string[] {
    if (!existsSync(this.root)) return [];
    ownedDirectory(this.root);
    const ids = readdirSync(this.root)
      .filter((name) => PROJECT.test(name))
      .sort();
    if (ids.length > MAX_PROJECTS) throw new Error('Node project budget exceeded');
    return ids;
  }
  list(): NodeProjectSummary[] {
    return this.ids().map((id) => this.inspect(id));
  }
  catalogInventory() {
    return inspectHostingCatalog(this.ids(), (id) => this.inspect(id));
  }
  inspect(id: string): NodeProjectSummary {
    return this.summary(this.record(id));
  }
  create(name: unknown): NodeProjectSummary {
    const title = safeName(name);
    if (!existsSync(this.root)) mkdirSync(this.root, { mode: 0o700 });
    ownedDirectory(this.root);
    return this.mutation(() => {
      if (this.ids().length >= MAX_PROJECTS) throw new RangeError('Node project limit reached');
      const id = 'node-' + identifier();
      const folder = path.join(this.root, id);
      mkdirSync(folder, { mode: 0o700 });
      mkdirSync(path.join(folder, 'releases'), { mode: 0o700 });
      const marker: NodeProjectRecord = {
        schema: 1,
        owner: 'pockethost-node',
        id,
        name: title,
        createdAt: new Date().toISOString(),
        candidateRelease: null,
        previousCandidate: null,
        history: [],
      };
      writeAtomic(folder, MARKER, JSON.stringify(marker) + '\n');
      return this.summary(marker);
    });
  }
  stage(
    id: string,
    input: unknown,
    expectedCandidate?: string | null,
    expectedRevision?: number,
  ): { project: NodeProjectSummary; plan: NodeDependencyPlan; unchanged: boolean } {
    const source = cleanSource(input);
    return this.stagePrepared(
      id,
      expectedCandidate,
      expectedRevision,
      source.plan,
      (current) =>
        !current.sourceProofFiles.includes(ARTIFACT_MANIFEST) &&
        current.source.manifest === source.manifest &&
        current.source.lock === source.lock &&
        current.source.server === source.source &&
        JSON.stringify(current.source.extraFiles ?? {}) === JSON.stringify(source.extraFiles) &&
        JSON.stringify(current.source.assetFiles ?? {}) === JSON.stringify(source.assetFiles),
      (stage, release) => {
        const payloadBytes =
          Buffer.byteLength(source.manifest) +
          Buffer.byteLength(source.lock) +
          Buffer.byteLength(source.source) +
          2 * Buffer.byteLength(JSON.stringify(source.extraFiles)) +
          2 * Buffer.byteLength(JSON.stringify(source.assetFiles));
        requireHostingStageHeadroom(stage, payloadBytes, 'Node source staging');
        for (const [name, content] of [
          ['package.json', source.manifest],
          ['package-lock.json', source.lock],
          ['server.mjs', source.source],
        ] as const) {
          writeFileSync(path.join(stage, name), content, { flag: 'wx', mode: 0o600 });
        }
        const extraNames = Object.keys(source.extraFiles);
        const assetNames = Object.keys(source.assetFiles);
        if (extraNames.length || assetNames.length) {
          const extras = JSON.stringify(source.extraFiles);
          writeFileSync(path.join(stage, EXTRA_MANIFEST), extras, { flag: 'wx', mode: 0o600 });
          for (const name of extraNames) {
            const filename = path.join(stage, name);
            mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
            writeFileSync(filename, source.extraFiles[name]!, { flag: 'wx', mode: 0o600 });
          }
        }
        if (assetNames.length) {
          writeFileSync(path.join(stage, ASSET_MANIFEST), JSON.stringify(source.assetFiles), {
            flag: 'wx',
            mode: 0o600,
          });
          for (const name of assetNames) {
            const filename = path.join(stage, name);
            mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
            writeFileSync(filename, decodeNodeAsset(name, source.assetFiles[name]), {
              flag: 'wx',
              mode: 0o600,
            });
          }
        }
        writeFileSync(
          path.join(stage, RELEASE_PROOF),
          JSON.stringify({
            schema: assetNames.length ? 3 : extraNames.length ? 2 : 1,
            owner: 'pockethost-node-source',
            id: release,
            manifestDigest: digest(source.manifest),
            lockDigest: digest(source.lock),
            sourceDigest: digest(source.source),
            ...(extraNames.length || assetNames.length
              ? { extraFilesDigest: digest(JSON.stringify(source.extraFiles)) }
              : {}),
            ...(assetNames.length
              ? { assetFilesDigest: digest(JSON.stringify(source.assetFiles)) }
              : {}),
          }) + '\n',
          { flag: 'wx', mode: 0o600 },
        );
      },
    );
  }

  /** Internal verified artifact staging; not yet admitted by the small-source HTTP routes. */
  stageArtifact(
    id: string,
    artifact: VerifiedSourceArtifact,
    expectedCandidate: string | null,
    expectedRevision: number,
  ): { project: NodeProjectSummary; plan: NodeDependencyPlan; unchanged: boolean } {
    ownedDirectory(artifact.directory);
    const manifests = artifact.files.filter((file) => file.relative === 'package.json');
    if (manifests.length !== 1) throw new RangeError('Node artifact requires one manifest');
    const manifestFile = manifests[0]!;
    verifyAttestedSourceFile(artifact.directory, manifestFile);
    const manifestText = privateFile(path.join(artifact.directory, 'package.json'));
    if (
      Buffer.byteLength(manifestText) !== manifestFile.bytes ||
      digest(manifestText) !== manifestFile.sha256
    )
      throw new Error('Node artifact root bytes mismatch');
    const entrypoint = reviewedArtifactEntrypoint(manifestText);
    const files = canonicalArtifactFiles(artifact.files, false, entrypoint);
    if (files.reduce((sum, file) => sum + file.bytes, 0) !== artifact.bytes)
      throw new RangeError('Node artifact byte count mismatch');
    const { source, plan } = inspectArtifactPayload(artifact.directory, files, entrypoint);
    const manifest = JSON.stringify(files);
    return this.stagePrepared(
      id,
      expectedCandidate,
      expectedRevision,
      plan,
      (current) =>
        current.sourceProofFiles.includes(ARTIFACT_MANIFEST) &&
        JSON.stringify(current.sourceFiles) === manifest,
      (stage, release) => {
        requireHostingStageHeadroom(stage, artifact.bytes, 'Node artifact staging');
        for (const file of files) copyAttestedSourceFile(artifact.directory, stage, file);
        writeFileSync(path.join(stage, ARTIFACT_MANIFEST), manifest, { flag: 'wx', mode: 0o600 });
        const proof = {
          schema: 4,
          owner: 'pockethost-node-source',
          id: release,
          manifestDigest: digest(source.manifest),
          lockDigest: digest(source.lock),
          sourceDigest: digest(source.server),
          artifactDigest: digest(manifest),
        };
        writeFileSync(path.join(stage, RELEASE_PROOF), JSON.stringify(proof) + '\n', {
          flag: 'wx',
          mode: 0o600,
        });
        readCompactNodeRelease(
          stage,
          release,
          JSON.parse(privateFile(path.join(stage, RELEASE_PROOF), 1024)),
        );
      },
    );
  }

  private stagePrepared(
    id: string,
    expectedCandidate: string | null | undefined,
    expectedRevision: number | undefined,
    plan: NodeDependencyPlan,
    same: (current: ReturnType<typeof readVerifiedNodeRelease>) => boolean,
    materialize: (stage: string, release: string) => void,
  ): { project: NodeProjectSummary; plan: NodeDependencyPlan; unchanged: boolean } {
    if (
      expectedCandidate !== undefined &&
      expectedCandidate !== null &&
      !RELEASE.test(expectedCandidate)
    )
      throw new RangeError('Invalid expected Node candidate');
    if (
      expectedRevision !== undefined &&
      (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 30)
    )
      throw new RangeError('Invalid expected Node revision');
    return this.mutation(() => {
      const marker = this.record(id);
      // Identity and monotonic history prevent A -> B -> A conflicts.
      if (
        (expectedCandidate !== undefined && marker.candidateRelease !== expectedCandidate) ||
        (expectedRevision !== undefined && marker.history.length !== expectedRevision)
      )
        throw new Error('Node candidate changed; reload before staging');
      const releases = path.join(this.projectPath(id), 'releases');
      if (marker.candidateRelease) {
        // Under mutation lock, re-attest source digests on retries.
        const proof = path.join(releases, marker.candidateRelease, RELEASE_PROOF);
        let proven = true;
        try {
          lstatSync(proof);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          proven = false; // Historic unproven source must be re-staged.
        }
        if (proven) {
          const current = this.release(id, marker.candidateRelease);
          if (same(current)) return { project: this.summary(marker), plan, unchanged: true };
        }
      }
      if (
        readdirSync(releases).filter((name) => RELEASE.test(name)).length >= MAX_RELEASES ||
        marker.history.length >= 30
      )
        throw new RangeError('Node release budget reached');
      const release = 'r-' + identifier();
      const stage = path.join(releases, '.stage-' + identifier());
      mkdirSync(stage, { mode: 0o700 });
      try {
        materialize(stage, release);
        ownedDirectory(stage);
        renameSync(stage, path.join(releases, release));
        const previous = marker.candidateRelease;
        marker.previousCandidate = previous;
        marker.candidateRelease = release;
        marker.history.push({
          at: new Date().toISOString(),
          action: 'stage',
          from: previous,
          to: release,
        });
        writeAtomic(this.projectPath(id), MARKER, JSON.stringify(marker) + '\n');
        return { project: this.summary(marker), plan, unchanged: false };
      } finally {
        if (existsSync(stage)) rmSync(stage, { recursive: true });
      }
    });
  }
  candidates(id: string): NodeCandidateRelease[] {
    const marker = this.record(id);
    const releases = path.join(this.projectPath(id), 'releases');
    return readdirSync(releases)
      .filter((name) => RELEASE.test(name))
      .sort()
      .map((name) => {
        const folder = path.join(releases, name);
        ownedDirectory(folder);
        const plan = planNodeDependencies(
          JSON.parse(privateFile(path.join(folder, 'package.json'))),
          JSON.parse(privateFile(path.join(folder, 'package-lock.json'))),
        );
        const proofFile = path.join(folder, RELEASE_PROOF);
        let sourceIntegrity: NodeCandidateRelease['sourceIntegrity'] = 'verified';
        try {
          lstatSync(proofFile);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          privateFile(path.join(folder, 'server.mjs'), ENTRY_BYTES);
          sourceIntegrity = 'legacy-needs-restaging';
        }
        // Existing proofs must validate their attested layout, including the reviewed entrypoint.
        if (sourceIntegrity === 'verified') this.release(id, name);
        return {
          id: name,
          sourceIntegrity,
          active: false,
          candidate: marker.candidateRelease === name,
          previousCandidate: marker.previousCandidate === name,
          dependencyPlan: plan,
        };
      });
  }
  /** Re-attest source and immutable release files immediately before a host operation. */
  release(id: string, releaseId: string) {
    const marker = this.record(id);
    const projectFolder = this.projectPath(id);
    return {
      project: this.summary(marker),
      projectFolder,
      ...readVerifiedNodeRelease(projectFolder, releaseId),
    };
  }

  /** Compact candidate readback: verified payload identities, never a partial editor document. */
  candidateArtifact(id: string) {
    const marker = this.record(id);
    if (!marker.candidateRelease) throw new RangeError('No staged Node source candidate');
    const verified = this.release(id, marker.candidateRelease);
    if (!verified.sourceProofFiles.includes(ARTIFACT_MANIFEST)) return null;
    return this.compactReadback(verified, marker.candidateRelease);
  }

  private compactReadback(
    verified: ReturnType<NodeProjectHost['release']>,
    candidateRelease: string,
  ) {
    const files = verified.sourceFiles.map((file) => {
      const filename = path.join(verified.folder, file.relative);
      const bytes =
        file.kind === 'asset' ? privateBytes(filename) : Buffer.from(privateFile(filename));
      if (
        bytes.length !== file.bytes ||
        createHash('sha256').update(bytes).digest('hex') !== file.sha256
      )
        throw new Error('Node artifact readback bytes changed');
      return {
        relative: file.relative,
        bytes: file.bytes,
        sha256: file.sha256,
        gitSha: createHash('sha1')
          .update('blob ' + bytes.length + '\0')
          .update(bytes)
          .digest('hex'),
      };
    });
    return {
      kind: 'artifact' as const,
      release: candidateRelease,
      revision: verified.project.deploymentCount,
      files,
    };
  }

  /** Only expose the verified current candidate; no arbitrary file reads. */
  candidateSourceReadback(id: string) {
    const marker = this.record(id);
    if (!marker.candidateRelease) throw new RangeError('No staged Node source candidate');
    const verified = this.release(id, marker.candidateRelease);
    if (verified.sourceProofFiles.includes(ARTIFACT_MANIFEST))
      return this.compactReadback(verified, marker.candidateRelease);
    return {
      release: marker.candidateRelease,
      manifest: verified.source.manifest,
      lockfile: verified.source.lock,
      serverSource: verified.source.server,
      ...(verified.source.extraFiles ? { extraFiles: verified.source.extraFiles } : {}),
      ...(verified.source.assetFiles ? { assetFiles: verified.source.assetFiles } : {}),
    };
  }

  candidateSource(id: string): {
    release: string;
    manifest: string;
    lockfile: string;
    serverSource: string;
    extraFiles?: Record<string, string>;
    assetFiles?: Record<string, string>;
  } {
    const result = this.candidateSourceReadback(id);
    if ('kind' in result)
      throw new RangeError(
        'Large Node artifact uses verified file inventory, not the small-source editor',
      );
    return result;
  }

  restoreCandidate(
    id: string,
    expectedCandidate?: string,
    expectedRevision?: number,
    release?: string,
  ): NodeProjectSummary {
    if (expectedCandidate !== undefined && !RELEASE.test(expectedCandidate))
      throw new RangeError('Invalid expected Node candidate');
    if (
      expectedRevision !== undefined &&
      (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 30)
    )
      throw new RangeError('Invalid expected Node revision');
    return this.mutation(() => {
      const marker = this.record(id);
      if (
        (expectedCandidate !== undefined && marker.candidateRelease !== expectedCandidate) ||
        (expectedRevision !== undefined && marker.history.length !== expectedRevision)
      )
        throw new Error('Node candidate changed; reload before restoring');
      const old = marker.candidateRelease;
      const next = release ?? marker.previousCandidate;
      if (!next || next === old) throw new RangeError('No different previous source candidate');
      // Restoring a candidate must not resurrect tampered or legacy source.
      this.release(id, next);
      marker.candidateRelease = next;
      marker.previousCandidate = old;
      if (marker.history.length >= 30) throw new RangeError('Node release history budget reached');
      marker.history.push({
        at: new Date().toISOString(),
        action: 'restore-candidate',
        from: old,
        to: next,
      });
      writeAtomic(this.projectPath(id), MARKER, JSON.stringify(marker) + '\n');
      return this.summary(marker);
    });
  }
}
