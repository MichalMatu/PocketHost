import path from 'node:path';
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, opendirSync, readdirSync, rmdirSync, unlinkSync, writeFileSync, type Stats } from 'node:fs';
import { acquireStandaloneLifecycleLock, releaseRecoveryLock } from './termux-file-attestation.ts';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { inspectDraftArchiveForDeletion } from './hosting-draft-restore.ts';
import { listRetainedProjectArchives } from './hosting-retained-archives.ts';
import { inspectProvisionedNodeArchive } from './node-archive-preflight.ts';
import { inspectProvisionedPythonArchive } from './python-archive-preflight.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import { verifyRetiredHostingUnitTree } from './hosting-retired-unit.ts';
import { UNIT_MARKER } from './node-runit-records.ts';
import { PYTHON_ARCHIVE_INTENT } from './python-runit-unit.ts';
import { nodeHostingUnitName } from '../../shared/node-hosting-projection.ts';

type Options = Parameters<typeof inspectDraftArchiveForDeletion>[0];
const MAX_ENTRIES = 60000;
const MAX_DEPTH = 32;
const MAX_MS = 5000;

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

/** Read-only, bounded approval inventory. No traversal of links, other
 * projects, backup repositories or independent snapshots. Unknown filesystem
 * layouts fail closed. Generated supervisor FIFOs are admitted only after the
 * existing unit-tree and exited-supervisor proofs have passed. */
function deletionPlan(options: Options, id: string) {
  const { root, serviceRoot, logRoot, registerFile, kind, nodeDataRoot } = options;
  if (!new RegExp('^' + kind + '-[a-f0-9]{32}$').test(id))
    throw new RangeError('Invalid archive deletion identity');
  const catalog = listRetainedProjectArchives(root, kind).find((item) => item.id === id);
  if (!catalog || catalog.state !== 'retained' || catalog.layout === 'unknown')
    throw new Error('Archive deletion requires reconciliation');
  const entry = kind === 'node' ? path.join(root + '-retired', id) : path.join(root, '.retired', id);
  const scopes = [{ label: 'archive', folder: entry }];
  let reviewed: { revision: string; name: string };
  if (kind === 'node') {
    if (!nodeDataRoot) throw new Error('Node data root required');
    distinctRoots([root, root + '-retired', serviceRoot, logRoot, nodeDataRoot]);
    const data = new NodeProjectDataScope(root, nodeDataRoot).inspectRetained(id);
    if (data.state === 'owned-private') {
      privateRoot(nodeDataRoot);
      scopes.push({ label: 'data', folder: path.join(nodeDataRoot, id) });
    }
    if (catalog.layout === 'provisioned') {
      reviewed = inspectProvisionedNodeArchive({ root, serviceRoot, logRoot, registerFile, nodeDataRoot }, id);
      verifyRetiredHostingUnitTree(path.join(entry, 'unit'), [UNIT_MARKER]);
      scopes.push({ label: 'logs', folder: path.join(logRoot, nodeHostingUnitName(id)) });
    } else reviewed = inspectDraftArchiveForDeletion(options, id);
  } else {
    distinctRoots([root, serviceRoot, logRoot]);
    if (catalog.layout === 'provisioned') {
      reviewed = inspectProvisionedPythonArchive({
        root, serviceRoot, logRoot, registerFile, container: options.pythonContainer,
      }, id);
      verifyRetiredHostingUnitTree(path.join(entry, 'unit'), [
        'python-launch.json', '.pockethost-python-unit.json', PYTHON_ARCHIVE_INTENT, 'python-lifecycle.json',
      ]);
    } else reviewed = inspectDraftArchiveForDeletion(options, id);
  }
  if (reviewed.name !== catalog.name) throw new Error('Archive deletion name changed');
  const hash = createHash('sha256').update(JSON.stringify([kind, id, catalog.layout, reviewed.revision]));
  const started = performance.now();
  let count = 0;
  let bytes = 0;
  const proofEntries: { absolute: string; stat: Stats }[] = [];
  const reports = scopes.map(({ label, folder }) => {
    const device = privateRoot(folder).dev;
    const beforeCount = count;
    const beforeBytes = bytes;
    const visit = (absolute: string, relative: string, depth: number) => {
      if (++count > MAX_ENTRIES || depth > MAX_DEPTH || performance.now() - started > MAX_MS)
        throw new Error('Archive deletion inventory budget exceeded');
      const stat = lstatSync(absolute);
      if (stat.uid !== process.getuid?.() || stat.dev !== device || stat.isSymbolicLink())
        throw new Error('Foreign or linked archive deletion entry');
      const fifo = catalog.layout === 'provisioned' && label === 'archive' &&
        /^unit\/(?:log\/)?supervise\/(?:ok|control)$/.test(relative) && stat.isFIFO();
      if (stat.isDirectory()) {
        checkedDirectory(absolute);
        if ((stat.mode & 0o022) !== 0) throw new Error('Unsafe archive deletion directory');
      } else {
        if ((!stat.isFile() && !fifo) || stat.nlink !== 1 || (stat.mode & 0o022) !== 0)
          throw new Error('Unsafe or linked archive deletion file');
        if (stat.isFile()) bytes += stat.size;
      }
      proofEntries.push({ absolute, stat });
      hash.update(JSON.stringify([label, relative, stat.dev, stat.ino, stat.mode, stat.nlink,
        stat.size, stat.mtimeMs, stat.ctimeMs]));
      if (!stat.isDirectory()) return;
      const handle = opendirSync(absolute);
      const names: string[] = [];
      try {
        for (let item = handle.readSync(); item; item = handle.readSync()) {
          if (names.length + count >= MAX_ENTRIES || performance.now() - started > MAX_MS)
            throw new Error('Archive deletion inventory budget exceeded');
          if (/[\u0000-\u001f\u007f]/.test(item.name))
            throw new Error('Unsafe archive deletion filename');
          names.push(item.name);
        }
      } finally { handle.closeSync(); }
      for (const name of names.sort())
        visit(path.join(absolute, name), relative ? relative + '/' + name : name, depth + 1);
      const after = lstatSync(absolute);
      if (after.dev !== stat.dev || after.ino !== stat.ino || after.mtimeMs !== stat.mtimeMs ||
          after.ctimeMs !== stat.ctimeMs)
        throw new Error('Archive deletion inventory changed');
    };
    visit(folder, '', 0);
    return { scope: label, entries: count - beforeCount, bytes: bytes - beforeBytes };
  });
  return { entry, proofEntries, summary: { id, kind, name: reviewed.name, layout: catalog.layout,
    revision: hash.digest('hex'), scopes: reports, entries: count, bytes,
    state: 'reviewed-retained' as const } };
}


export function inspectArchiveDeletion(options: Options, id: string) {
  return deletionPlan(options, id).summary;
}

function removeReviewedEntry(absolute: string, before: Stats) {
  checkedDirectory(path.dirname(absolute));
  const now = lstatSync(absolute);
  if (now.uid !== before.uid || now.dev !== before.dev || now.ino !== before.ino ||
      now.mode !== before.mode || now.isSymbolicLink())
    throw new Error('Archive deletion identity changed; reconciliation required');
  if (before.isDirectory()) {
    // Child removal changes directory timestamps and link counts. rmdir
    // refuses unexpected remaining entries; never recursively sweep them.
    checkedDirectory(absolute);
    rmdirSync(absolute);
  } else {
    if (now.nlink !== 1 || now.size !== before.size ||
        now.mtimeMs !== before.mtimeMs || now.ctimeMs !== before.ctimeMs)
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
export function deleteReviewedArchive(options: Options, id: string, approval: unknown) {
  privateRoot(options.root);
  const lockPath = path.join(options.root, '.node-ports.lock');
  const rootUnlock = options.kind === 'python'
    ? acquireStandaloneLifecycleLock(path.join(options.root, '.pockethost-python.json'))
    : (() => {
        const fd = openSync(lockPath, 'wx', 0o600);
        return () => {
          try { releaseRecoveryLock(fd, lockPath); } finally { closeSync(fd); }
        };
      })();
  try {
    const registryUnlock = acquireStandaloneLifecycleLock(options.registerFile);
    try {
      const plan = deletionPlan(options, id);
      const review = plan.summary;
      if (!approval || typeof approval !== 'object' || Array.isArray(approval) ||
          Object.keys(approval).sort().join(',') !== 'approved,expectedRevision,name' ||
          !('approved' in approval) || approval.approved !== true ||
          !('expectedRevision' in approval) || approval.expectedRevision !== review.revision ||
          !('name' in approval) || approval.name !== review.name)
        throw new Error('Explicit archived project name and current deletion revision required');
      const rootProof = plan.proofEntries.find((item) => item.absolute === plan.entry);
      if (!rootProof || !rootProof.stat.isDirectory())
        throw new Error('Archive deletion root proof missing');
      const intent = path.join(plan.entry, '.delete-intent.json');
      const intentText = JSON.stringify({ schema: 1, id, revision: review.revision }) + '\n';
      writeFileSync(intent, intentText, { flag: 'wx', mode: 0o600, flush: true });
      // Reversed pre-order removes children before parents. Detached data/logs
      // are removed first, while the exact archived ID remains a visible fence.
      for (const item of plan.proofEntries.reverse()) {
        if (item.absolute !== plan.entry) removeReviewedEntry(item.absolute, item.stat);
      }
      if (readdirSync(plan.entry).join(',') !== '.delete-intent.json' ||
          privateText(intent) !== intentText)
        throw new Error('Archive deletion cleanup requires reconciliation');
      unlinkSync(intent);
      removeReviewedEntry(plan.entry, rootProof.stat);
      return { deleted: id, revision: review.revision };
    } finally { registryUnlock(); }
  } finally { rootUnlock(); }
}
