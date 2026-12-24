import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readdirSync, renameSync, rmdirSync } from 'node:fs';
import path from 'node:path';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { NodeProjectHost, readVerifiedNodeRelease, validateMarker } from './node-project-host.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { acquireStandaloneLifecycleLock, releaseRecoveryLock } from './termux-file-attestation.ts';
import { readRunitRegistry } from './termux-runit-registry.ts';
import { nodeHostingUnitName } from '../../shared/node-hosting-projection.ts';

type Options = {
  kind: 'node' | 'python';
  root: string;
  serviceRoot: string;
  logRoot: string;
  registerFile: string;
  nodeDataRoot?: string;
  pythonContainer: string;
};

function privateDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0) throw new Error('Untrusted archive directory');
}

function draft(
  options: Options,
  id: string,
  purpose: 'restore' | 'delete' | 'active-delete' = 'restore',
) {
  const { kind, root, serviceRoot, logRoot, registerFile } = options;
  if (!new RegExp('^' + kind + '-[a-f0-9]{32}$').test(id))
    throw new RangeError('Invalid archived project identity');
  privateDirectory(root);
  const archive = kind === 'node' ? root + '-retired' : path.join(root, '.retired');
  const active = purpose === 'active-delete';
  const target = path.join(root, id);
  const entry = path.join(archive, id);
  if (!active) {
    privateDirectory(archive);
    privateDirectory(entry);
  } else {
    if (!absent(archive)) privateDirectory(archive);
    if (!absent(entry)) throw new Error('Project archive requires reconciliation');
  }
  const folder = active ? target : kind === 'node' ? path.join(entry, 'project') : entry;
  const unit = kind === 'node' ? nodeHostingUnitName(id) : id;
  checkedDirectory(serviceRoot);
  checkedDirectory(logRoot);
  if (
    (!active && !absent(target)) ||
    !absent(path.join(serviceRoot, unit)) ||
    !absent(path.join(logRoot, unit)) ||
    readRunitRegistry(registerFile).some((item) => item.name === unit)
  )
    throw new Error('Archived project identity or service collision');
  if (!active && kind === 'node' && readdirSync(entry).join(',') !== 'project')
    throw new Error('Provisioned or incomplete archive requires reconciliation');
  privateDirectory(folder);
  const expected =
    kind === 'node' ? '.pockethost-node.json,releases' : '.pockethost-python.json,data,releases';
  if (readdirSync(folder).sort().join(',') !== expected)
    throw new Error('Only untouched, never-provisioned archives can be restored here');
  const releasesRoot = path.join(folder, 'releases');
  privateDirectory(releasesRoot);
  const releases = readdirSync(releasesRoot).sort();
  if (releases.length > 12 || releases.some((release) => !/^r-[a-f0-9]{32}$/.test(release)))
    throw new Error('Unverified archive release inventory');
  const marker = privateText(path.join(folder, '.pockethost-' + kind + '.json'), 65536);
  const hash = createHash('sha256').update(marker).update(JSON.stringify(releases));
  let name: string;
  if (kind === 'node') {
    const project = validateMarker(marker, id);
    if (
      [project.candidateRelease, project.previousCandidate].some(
        (release) => release !== null && !releases.includes(release),
      ) ||
      (project.candidateRelease === null && releases.length !== 0)
    )
      throw new Error('Node archive candidate changed');
    // Reuse the live source verifier for either exact draft location.
    for (const release of releases) {
      const verified = readVerifiedNodeRelease(folder, release);
      hash.update(verified.sourceRevisionEvidence);
    }
    name = project.name;
    if (purpose === 'restore' && new NodeProjectHost(root).list().length >= HOSTING_INSTALLED_LIMIT)
      throw new Error('Node project limit reached');
    // Detached data remains keyed by ID; never copy, reassign or delete it.
    if (!options.nodeDataRoot) throw new Error('Node data root is required');
    if (!absent(options.nodeDataRoot)) {
      privateDirectory(options.nodeDataRoot);
      const data = path.join(options.nodeDataRoot, id);
      if (!absent(data)) privateDirectory(data);
    }
  } else {
    const projects = new PythonProjectHost(active ? root : archive);
    const project = projects.inspect(id);
    name = project.name;
    privateDirectory(path.join(folder, 'data'));
    if (readdirSync(path.join(folder, 'data')).length)
      throw new Error('Python draft has unexpected mutable data');
    for (const release of releases) {
      const dir = path.join(releasesRoot, release);
      projects.assertArchivableDraftRelease(id, release, !active);
      // Bind restore approval to the retained preparation layout as well as source.
      hash.update(JSON.stringify(readdirSync(dir).sort()));
      hash.update(privateText(path.join(dir, '.pockethost-python-source.json'), 2 * 1024 * 1024));
    }
    const candidate = project.candidateRelease;
    if (candidate === null ? releases.length !== 0 : !releases.includes(candidate))
      throw new Error('Python archive candidate changed');
    if (
      purpose === 'restore' &&
      new PythonProjectHost(root).list().length >= HOSTING_INSTALLED_LIMIT
    )
      throw new Error('Python project limit reached');
  }
  return { folder, entry, target, summary: { id, kind, name, revision: hash.digest('hex') } };
}

export function inspectDraftArchive(options: Options, id: string) {
  return draft(options, id).summary;
}

/** Deletion review does not consume an active project slot. Other ownership
 * and source checks remain identical to restore admission. */
export function inspectDraftArchiveForDeletion(options: Options, id: string) {
  return draft(options, id, 'delete').summary;
}

/** Never-provisioned active projects only. No service, log, archive or
 * pending runtime state can be adopted as a draft. */
export function inspectActiveDraftForDeletion(options: Options, id: string) {
  return draft(options, id, 'active-delete').summary;
}

/** Caller must hold existing HTTP mutation scope and publication admission.
 * Restore a re-attested draft; no unit recreation, start, data copy or backup mutation. */
export function restoreDraftArchive(options: Options, id: string, approval: unknown) {
  privateDirectory(options.root);
  const lockPath = path.join(options.root, '.node-ports.lock');
  const rootUnlock =
    options.kind === 'python'
      ? acquireStandaloneLifecycleLock(path.join(options.root, '.pockethost-python.json'))
      : (() => {
          const fd = openSync(lockPath, 'wx', 0o600);
          return () => {
            try {
              releaseRecoveryLock(fd, lockPath);
            } finally {
              closeSync(fd);
            }
          };
        })();
  try {
    const registryUnlock = acquireStandaloneLifecycleLock(options.registerFile);
    try {
      const item = draft(options, id);
      if (
        !approval ||
        typeof approval !== 'object' ||
        Array.isArray(approval) ||
        Object.keys(approval).sort().join(',') !== 'approved,expectedRevision' ||
        !('approved' in approval) ||
        approval.approved !== true ||
        !('expectedRevision' in approval) ||
        approval.expectedRevision !== item.summary.revision
      )
        throw new Error('Archived project changed or approval missing; refresh');
      const proof = lstatSync(item.folder);
      if (!absent(item.target)) throw new Error('Project identity collision');
      renameSync(item.folder, item.target);
      const after = lstatSync(item.target);
      if (!absent(item.folder) || proof.ino !== after.ino || proof.dev !== after.dev)
        throw new Error('Archive restoration readback unconfirmed');
      if (options.kind === 'node') rmdirSync(item.entry);
      const project =
        options.kind === 'node'
          ? new NodeProjectHost(options.root).inspect(id)
          : new PythonProjectHost(options.root).inspect(id);
      if (project.id !== id || project.name !== item.summary.name)
        throw new Error('Archive restoration catalog readback unconfirmed');
      return { restored: id, state: 'not-provisioned' as const };
    } finally {
      registryUnlock();
    }
  } finally {
    rootUnlock();
  }
}
