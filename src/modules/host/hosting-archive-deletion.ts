import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  opendirSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { acquireStandaloneLifecycleLock, releaseRecoveryLock } from './termux-file-attestation.ts';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import {
  inspectActiveDraftForDeletion,
  inspectDraftArchiveForDeletion,
} from './hosting-draft-restore.ts';
import { listRetainedProjectArchives } from './hosting-retained-archives.ts';
import {
  inspectProvisionedNodeArchive,
  inspectStoppedProvisionedNode,
} from './node-archive-preflight.ts';
import {
  inspectProvisionedPythonArchive,
  inspectStoppedProvisionedPython,
} from './python-archive-preflight.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import {
  verifyRetiredHostingUnitTree,
  verifyActiveHostingUnitTree,
} from './hosting-retired-unit.ts';
import { UNIT_MARKER } from './node-runit-records.ts';
import { PYTHON_ARCHIVE_INTENT } from './python-runit-unit.ts';
import { nodeHostingUnitName } from '../../shared/node-hosting-projection.ts';

type Options = Parameters<typeof inspectDraftArchiveForDeletion>[0];
const MAX_ENTRIES = 60000;
const MAX_DEPTH = 32;
const MAX_MS = 5000;

function hasControlCharacter(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

function privateRoot(folder: string) {
  checkedDirectory(folder);
  const proof = lstatSync(folder);
  if ((proof.mode & 0o077) !== 0) throw new Error('Untrusted archive deletion root');
  return proof;
}

function distinctRoots(roots: string[]) {
  for (const [i, root] of roots.entries()) {
    if (!path.isAbsolute(root) || path.normalize(root) !== root)
      throw new Error('Noncanonical archive deletion root');
    for (const other of roots.slice(i + 1)) {
      if (root === other || root.startsWith(other + path.sep) || other.startsWith(root + path.sep))
        throw new Error('Overlapping archive deletion roots');
    }
  }
}

type ProofEntry = { absolute: string; stat: Stats; link?: string };
type Scope = { label: string; folder: string };

// Admit links only below verified release dependency directories, never their targets.
function generatedLink(
  kind: Options['kind'],
  label: string,
  layout: 'draft' | 'provisioned',
  relative: string,
) {
  if (label !== 'project' && label !== 'archive') return false;
  const wrapped = label === 'archive' && (kind === 'node' || layout === 'provisioned');
  const name =
    wrapped && relative.startsWith('project/') ? relative.slice(8) : wrapped ? '' : relative;
  const dependency = kind === 'node' ? 'node_modules' : 'venv';
  return new RegExp('^releases/r-[a-f0-9]{32}/' + dependency + '/.+$').test(name);
}

function scanDeletionScopes(
  scopes: Scope[],
  kind: Options['kind'],
  layout: 'draft' | 'provisioned',
  hash: ReturnType<typeof createHash>,
) {
  const started = performance.now();
  let count = 0;
  let bytes = 0;
  const proofEntries: ProofEntry[] = [];
  const reports = scopes.map(({ label, folder }) => {
    const device = privateRoot(folder).dev;
    const beforeCount = count;
    const beforeBytes = bytes;
    const visit = (absolute: string, relative: string, depth: number) => {
      if (++count > MAX_ENTRIES || depth > MAX_DEPTH || performance.now() - started > MAX_MS)
        throw new Error('Archive deletion inventory budget exceeded');
      const stat = lstatSync(absolute);
      if (stat.uid !== process.getuid?.() || stat.dev !== device)
        throw new Error('Foreign archive deletion entry');
      if (stat.isSymbolicLink()) {
        if (!generatedLink(kind, label, layout, relative) || stat.nlink !== 1)
          throw new Error('Foreign or linked archive deletion entry');
        const link = readlinkSync(absolute);
        if (!link || Buffer.byteLength(link) > 4096 || hasControlCharacter(link))
          throw new Error('Unsafe generated dependency link');
        proofEntries.push({ absolute, stat, link });
        hash.update(
          JSON.stringify([
            label,
            relative,
            stat.dev,
            stat.ino,
            stat.mode,
            stat.nlink,
            stat.size,
            stat.mtimeMs,
            stat.ctimeMs,
            link,
          ]),
        );
        return;
      }
      const fifo =
        layout === 'provisioned' &&
        label === 'archive' &&
        /^unit\/(?:log\/)?supervise\/(?:ok|control)$/.test(relative) &&
        stat.isFIFO();
      if (stat.isDirectory()) {
        checkedDirectory(absolute);
        if ((stat.mode & 0o022) !== 0) throw new Error('Unsafe archive deletion directory');
      } else {
        if ((!stat.isFile() && !fifo) || stat.nlink !== 1 || (stat.mode & 0o022) !== 0)
          throw new Error('Unsafe or linked archive deletion file');
        if (stat.isFile()) bytes += stat.size;
      }
      proofEntries.push({ absolute, stat });
      hash.update(
        JSON.stringify([
          label,
          relative,
          stat.dev,
          stat.ino,
          stat.mode,
          stat.nlink,
          stat.size,
          stat.mtimeMs,
          stat.ctimeMs,
        ]),
      );
      if (!stat.isDirectory()) return;
      const handle = opendirSync(absolute);
      const names: string[] = [];
      try {
        for (let item = handle.readSync(); item; item = handle.readSync()) {
          if (names.length + count >= MAX_ENTRIES || performance.now() - started > MAX_MS)
            throw new Error('Archive deletion inventory budget exceeded');
          if (hasControlCharacter(item.name)) throw new Error('Unsafe archive deletion filename');
          names.push(item.name);
        }
      } finally {
        handle.closeSync();
      }
      for (const name of names.sort())
        visit(path.join(absolute, name), relative ? relative + '/' + name : name, depth + 1);
      const after = lstatSync(absolute);
      if (
        after.dev !== stat.dev ||
        after.ino !== stat.ino ||
        after.mtimeMs !== stat.mtimeMs ||
        after.ctimeMs !== stat.ctimeMs
      )
        throw new Error('Archive deletion inventory changed');
    };
    visit(folder, '', 0);
    return { scope: label, entries: count - beforeCount, bytes: bytes - beforeBytes };
  });
  return { proofEntries, reports, count, bytes };
}

/** Read-only, bounded approval inventory. No traversal of links, other
 * projects, backup repositories or independent snapshots. Unknown filesystem
 * layouts fail closed. Generated supervisor FIFOs are admitted only after the
 * existing unit-tree and exited-supervisor proofs have passed. */
function deletionPlan(options: Options, id: string, activeDraft = false) {
  const { root, serviceRoot, logRoot, registerFile, kind, nodeDataRoot } = options;
  if (!new RegExp('^' + kind + '-[a-f0-9]{32}$').test(id))
    throw new RangeError('Invalid archive deletion identity');
  const activeReview = activeDraft ? inspectActiveDraftForDeletion(options, id) : null;
  const catalog = activeReview
    ? { name: activeReview.name, layout: 'draft' as const, state: 'retained' as const }
    : listRetainedProjectArchives(root, kind).find((item) => item.id === id);
  if (!catalog || catalog.state !== 'retained' || catalog.layout === 'unknown')
    throw new Error('Archive deletion requires reconciliation');
  const archiveEntry =
    kind === 'node' ? path.join(root + '-retired', id) : path.join(root, '.retired', id);
  const entry = activeDraft ? path.join(root, id) : archiveEntry;
  const scopes = [{ label: activeDraft ? 'project' : 'archive', folder: entry }];
  let reviewed: { revision: string; name: string };
  if (kind === 'node') {
    if (!nodeDataRoot) throw new Error('Node data root required');
    distinctRoots([root, root + '-retired', serviceRoot, logRoot, nodeDataRoot]);
    const dataScope = new NodeProjectDataScope(root, nodeDataRoot);
    const data = activeDraft ? dataScope.inspect(id) : dataScope.inspectRetained(id);
    if (data.state === 'owned-private') {
      privateRoot(nodeDataRoot);
      scopes.push({ label: 'data', folder: path.join(nodeDataRoot, id) });
    }
    if (catalog.layout === 'provisioned') {
      reviewed = inspectProvisionedNodeArchive(
        { root, serviceRoot, logRoot, registerFile, nodeDataRoot },
        id,
      );
      verifyRetiredHostingUnitTree(path.join(entry, 'unit'), [UNIT_MARKER]);
      scopes.push({ label: 'logs', folder: path.join(logRoot, nodeHostingUnitName(id)) });
    } else reviewed = activeReview ?? inspectDraftArchiveForDeletion(options, id);
  } else {
    distinctRoots([root, serviceRoot, logRoot]);
    if (catalog.layout === 'provisioned') {
      reviewed = inspectProvisionedPythonArchive(
        {
          root,
          serviceRoot,
          logRoot,
          registerFile,
          container: options.pythonContainer,
        },
        id,
      );
      verifyRetiredHostingUnitTree(path.join(entry, 'unit'), [
        'python-launch.json',
        '.pockethost-python-unit.json',
        PYTHON_ARCHIVE_INTENT,
        'python-lifecycle.json',
      ]);
    } else reviewed = activeReview ?? inspectDraftArchiveForDeletion(options, id);
  }
  if (reviewed.name !== catalog.name) throw new Error('Archive deletion name changed');
  const hash = createHash('sha256').update(
    JSON.stringify(
      activeDraft
        ? [kind, id, catalog.layout, reviewed.revision, 'active']
        : [kind, id, catalog.layout, reviewed.revision],
    ),
  );
  const { proofEntries, reports, count, bytes } = scanDeletionScopes(
    scopes,
    kind,
    catalog.layout,
    hash,
  );
  return {
    entry,
    archiveEntry,
    proofEntries,
    summary: {
      id,
      kind,
      name: reviewed.name,
      layout: catalog.layout,
      revision: hash.digest('hex'),
      scopes: reports,
      entries: count,
      bytes,
      state: 'reviewed-retained' as const,
    },
  };
}

export function inspectArchiveDeletion(options: Options, id: string) {
  return deletionPlan(options, id).summary;
}

function removeReviewedEntry(absolute: string, before: Stats, link?: string) {
  checkedDirectory(path.dirname(absolute));
  const now = lstatSync(absolute);
  if (
    now.uid !== before.uid ||
    now.dev !== before.dev ||
    now.ino !== before.ino ||
    now.mode !== before.mode ||
    now.isSymbolicLink() !== (link !== undefined)
  )
    throw new Error('Archive deletion identity changed; reconciliation required');
  if (link !== undefined) {
    if (
      now.nlink !== 1 ||
      now.size !== before.size ||
      now.mtimeMs !== before.mtimeMs ||
      now.ctimeMs !== before.ctimeMs ||
      readlinkSync(absolute) !== link
    )
      throw new Error('Generated dependency link changed; reconciliation required');
    // Unlink only the reviewed directory entry, never its target.
    unlinkSync(absolute);
  } else if (before.isDirectory()) {
    // Child removal changes directory timestamps and link counts. rmdir
    // refuses unexpected remaining entries; never recursively sweep them.
    checkedDirectory(absolute);
    rmdirSync(absolute);
  } else {
    if (
      now.nlink !== 1 ||
      now.size !== before.size ||
      now.mtimeMs !== before.mtimeMs ||
      now.ctimeMs !== before.ctimeMs
    )
      throw new Error('Archive deletion file changed; reconciliation required');
    unlinkSync(absolute);
  }
  if (!absent(absolute)) throw new Error('Archive deletion readback unconfirmed');
}

/** Caller must hold existing serialized HTTP mutation/publication admission.
 * Re-review under lifecycle and registry locks. Keep an intent inside the
 * archived ID until all exact reviewed entries are removed. A partial failure
 * is fenced by the unknown archive layout; never replay or purge it blindly.
 * No active runtime, port, backup repository or independent snapshot is touched. */
function deleteReviewed(options: Options, id: string, approval: unknown, activeDraft: boolean) {
  privateRoot(options.root);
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
      const plan = deletionPlan(options, id, activeDraft);
      const review = plan.summary;
      if (
        !approval ||
        typeof approval !== 'object' ||
        Array.isArray(approval) ||
        Object.keys(approval).sort().join(',') !== 'approved,expectedRevision,name' ||
        !('approved' in approval) ||
        approval.approved !== true ||
        !('expectedRevision' in approval) ||
        approval.expectedRevision !== review.revision ||
        !('name' in approval) ||
        approval.name !== review.name
      )
        throw new Error('Explicit archived project name and current deletion revision required');
      const rootProof = plan.proofEntries.find((item) => item.absolute === plan.entry);
      if (!rootProof || !rootProof.stat.isDirectory())
        throw new Error('Archive deletion root proof missing');
      // Move only the reviewed draft into its existing inert retirement layout.
      // No new file inventory is adopted after approval; rebase the pinned
      // inode proofs onto the verified renamed directory.
      let deletionRoot = plan.entry;
      let deletionRootProof = rootProof.stat;
      if (activeDraft) {
        const archive = path.dirname(plan.archiveEntry);
        if (absent(archive)) mkdirSync(archive, { mode: 0o700 });
        const archiveProof = privateRoot(archive);
        if (archiveProof.dev !== rootProof.stat.dev || !absent(plan.archiveEntry))
          throw new Error('Draft deletion archive identity changed');
        const target =
          options.kind === 'node' ? path.join(plan.archiveEntry, 'project') : plan.archiveEntry;
        if (options.kind === 'node') mkdirSync(plan.archiveEntry, { mode: 0o700 });
        const current = privateRoot(plan.entry);
        if (
          current.dev !== rootProof.stat.dev ||
          current.ino !== rootProof.stat.ino ||
          current.mtimeMs !== rootProof.stat.mtimeMs ||
          current.ctimeMs !== rootProof.stat.ctimeMs ||
          !absent(target)
        )
          throw new Error('Draft deletion source changed');
        renameSync(plan.entry, target);
        const moved = privateRoot(target);
        if (!absent(plan.entry) || moved.dev !== current.dev || moved.ino !== current.ino)
          throw new Error('Draft deletion quarantine readback unconfirmed');
        for (const item of plan.proofEntries) {
          if (item.absolute === plan.entry || item.absolute.startsWith(plan.entry + path.sep))
            item.absolute = target + item.absolute.slice(plan.entry.length);
        }
        deletionRoot = plan.archiveEntry;
        deletionRootProof = privateRoot(deletionRoot);
      }
      const intent = path.join(deletionRoot, '.delete-intent.json');
      const intentText = JSON.stringify({ schema: 1, id, revision: review.revision }) + '\n';
      writeFileSync(intent, intentText, { flag: 'wx', mode: 0o600, flush: true });
      // Reversed pre-order removes children before parents. Detached data/logs
      // are removed first, while the exact archived ID remains a visible fence.
      for (const item of plan.proofEntries.reverse()) {
        if (item.absolute !== deletionRoot)
          removeReviewedEntry(item.absolute, item.stat, item.link);
      }
      if (
        readdirSync(deletionRoot).join(',') !== '.delete-intent.json' ||
        privateText(intent) !== intentText
      )
        throw new Error('Archive deletion cleanup requires reconciliation');
      unlinkSync(intent);
      removeReviewedEntry(deletionRoot, deletionRootProof);
      return { deleted: id, revision: review.revision };
    } finally {
      registryUnlock();
    }
  } finally {
    rootUnlock();
  }
}

/** Retained archive approval is distinct from active draft approval. */
export function deleteReviewedArchive(options: Options, id: string, approval: unknown) {
  return deleteReviewed(options, id, approval, false);
}

export function inspectActiveDraftDeletion(options: Options, id: string) {
  return deletionPlan(options, id, true).summary;
}

export function deleteReviewedActiveDraft(options: Options, id: string, approval: unknown) {
  return deleteReviewed(options, id, approval, true);
}

type StoppedOptions = Options &
  Pick<Parameters<typeof inspectStoppedProvisionedNode>[0], 'free' | 'status'> & {
    units?: Parameters<typeof inspectStoppedProvisionedPython>[0]['units'];
  };

function stoppedScopes(options: StoppedOptions, id: string): Scope[] {
  const { root, serviceRoot, logRoot, kind, nodeDataRoot } = options;
  distinctRoots(
    kind === 'node' && nodeDataRoot
      ? [root, root + '-retired', serviceRoot, logRoot, nodeDataRoot]
      : [root, serviceRoot, logRoot],
  );
  const unit = kind === 'node' ? nodeHostingUnitName(id) : id;
  const scopes = [{ label: 'project', folder: path.join(root, id) }];
  if (kind === 'node') {
    if (!nodeDataRoot) throw new Error('Node data root required');
    if (new NodeProjectDataScope(root, nodeDataRoot).inspect(id).state === 'owned-private')
      scopes.push({ label: 'data', folder: path.join(nodeDataRoot, id) });
  }
  scopes.push({ label: 'logs', folder: path.join(logRoot, unit) });
  return scopes;
}

async function stoppedDeletionPlan(options: StoppedOptions, id: string) {
  const { kind, serviceRoot, nodeDataRoot, units } = options;
  if (!new RegExp('^' + kind + '-[a-f0-9]{32}$').test(id))
    throw new RangeError('Invalid project deletion identity');
  const attest = () => {
    if (kind === 'node' && nodeDataRoot)
      return inspectStoppedProvisionedNode({ ...options, nodeDataRoot }, id);
    if (kind === 'python' && units)
      return inspectStoppedProvisionedPython(
        { ...options, units, container: options.pythonContainer },
        id,
      );
    throw new Error('Stopped project adapter unavailable');
  };
  const reviewed = await attest();
  const scopes = stoppedScopes(options, id);
  const unit = path.join(serviceRoot, kind === 'node' ? nodeHostingUnitName(id) : id);
  verifyActiveHostingUnitTree(
    unit,
    kind === 'node'
      ? [UNIT_MARKER]
      : ['python-launch.json', '.pockethost-python-unit.json', 'python-lifecycle.json'],
  );
  const unitProof = privateRoot(unit);
  const hash = createHash('sha256').update(
    JSON.stringify([kind, id, 'stopped-delete', reviewed.revision, unitProof.dev, unitProof.ino]),
  );
  const inventory = scanDeletionScopes(scopes, kind, 'draft', hash);
  const after = await attest();
  if (after.revision !== reviewed.revision) throw new Error('Stopped deletion admission changed');
  const currentUnit = privateRoot(unit);
  if (unitProof.dev !== currentUnit.dev || unitProof.ino !== currentUnit.ino)
    throw new Error('Stopped unit identity changed');
  // No absolute paths or runtime configuration are returned to the caller.
  return {
    scopes,
    unitProof,
    inventory,
    reviewed,
    summary: {
      id,
      kind,
      name: reviewed.name,
      layout: 'provisioned' as const,
      revision: hash.digest('hex'),
      scopes: inventory.reports,
      entries: inventory.count,
      bytes: inventory.bytes,
      state: 'reviewed-stopped' as const,
    },
  };
}

export async function inspectStoppedProjectDeletion(options: StoppedOptions, id: string) {
  return (await stoppedDeletionPlan(options, id)).summary;
}

function relativeProofs(entries: ProofEntry[], folder: string) {
  return entries
    .filter((item) => item.absolute === folder || item.absolute.startsWith(folder + path.sep))
    .map(({ absolute, stat, link }) => {
      const relative = path.relative(folder, absolute);
      // A same-filesystem rename changes the root ctime, not its children.
      return [
        relative,
        stat.dev,
        stat.ino,
        stat.uid,
        stat.mode,
        stat.nlink,
        stat.size,
        stat.mtimeMs,
        relative === '' ? null : stat.ctimeMs,
        link ?? null,
      ];
    });
}

/** Existing archive adapter must serialize and attest the actual retirement.
 * Never adopt newly discovered user files after the user's confirmation.
 * An archive that changed during detach is retained for a new explicit review.
 * Final deletion rechecks the exact archived revision under its existing locks. */
export async function deleteStoppedProject(
  options: StoppedOptions,
  id: string,
  approval: unknown,
  retire: (reviewed: {
    name: string;
    candidateRelease: string | null;
    activeRelease: string;
  }) => Promise<unknown>,
) {
  const before = await stoppedDeletionPlan(options, id);
  const { summary } = before;
  if (
    !approval ||
    typeof approval !== 'object' ||
    Array.isArray(approval) ||
    Object.keys(approval).sort().join(',') !== 'approved,expectedRevision,name' ||
    !('approved' in approval) ||
    approval.approved !== true ||
    !('name' in approval) ||
    approval.name !== summary.name ||
    !('expectedRevision' in approval) ||
    approval.expectedRevision !== summary.revision
  )
    throw new Error('Explicit stopped project name and current deletion revision required');
  if (!before.reviewed.activeRelease) throw new Error('Stopped release proof missing');
  await retire({
    name: summary.name,
    candidateRelease: before.reviewed.candidateRelease,
    activeRelease: before.reviewed.activeRelease,
  });
  if (!absent(path.join(options.root, id)))
    throw new Error('Stopped project retirement readback unconfirmed');
  const retained = listRetainedProjectArchives(options.root, options.kind).find(
    (item) => item.id === id,
  );
  if (!retained || retained.state !== 'retained' || retained.layout !== 'provisioned')
    throw new Error('Stopped project retirement requires reconciliation');
  const preserved = { archived: id, state: 'archived-review-required' as const };
  let after: ReturnType<typeof deletionPlan>;
  try {
    after = deletionPlan(options, id);
    const unit = privateRoot(path.join(after.entry, 'unit'));
    if (unit.dev !== before.unitProof.dev || unit.ino !== before.unitProof.ino) return preserved;
    const project = path.join(after.entry, 'project');
    const logs =
      options.kind === 'python'
        ? path.join(after.entry, 'logs')
        : path.join(options.logRoot, nodeHostingUnitName(id));
    const data = options.nodeDataRoot ? path.join(options.nodeDataRoot, id) : null;
    for (const scope of before.scopes) {
      const target = scope.label === 'project' ? project : scope.label === 'logs' ? logs : data;
      if (
        !target ||
        JSON.stringify(relativeProofs(before.inventory.proofEntries, scope.folder)) !==
          JSON.stringify(relativeProofs(after.proofEntries, target))
      )
        return preserved;
    }
    if (
      options.kind === 'node' &&
      data &&
      !before.scopes.some((scope) => scope.label === 'data') &&
      !absent(data)
    )
      return preserved;
  } catch {
    // No deletion attempted. A newly archived project can be reviewed again.
    return preserved;
  }
  const deleted = deleteReviewedArchive(options, id, {
    approved: true,
    name: summary.name,
    expectedRevision: after.summary.revision,
  });
  return { deleted: deleted.deleted, revision: summary.revision };
}
