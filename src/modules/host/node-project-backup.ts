import { closeSync, mkdirSync, openSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { absent, privateText } from './node-runit-storage.ts';
import { distinctRoots, privateRoot } from './hosting-deletion-tree.ts';
import { acquireStandaloneLifecycleLock, releaseRecoveryLock } from './termux-file-attestation.ts';
import {
  inspectActiveDraftForDeletion,
  inspectDraftArchiveForDeletion,
} from './hosting-draft-restore.ts';
import {
  inspectProvisionedNodeArchive,
  inspectStoppedProvisionedNode,
} from './node-archive-preflight.ts';
import { readVerifiedNodeRelease, validateMarker } from './node-project-host.ts';
import { copyAttestedSourceFile } from './hosting-source-artifact.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import { NodeProjectDataSnapshots } from './node-project-data-snapshot.ts';
import { createProjectBackup, projectBackupState } from './hosting-project-backup.ts';
import type { Exec } from './termux-admin.ts';

type Context = Parameters<typeof inspectStoppedProvisionedNode>[0];

const RESTORE_RECEIPT = '.pockethost-node-restore.json';

/** A retained restore receipt is owned provenance, not permission to accept other files. */
export function reviewNodeBackupEntries(folder: string, id: string, provisioned: boolean) {
  const receiptPath = path.join(folder, RESTORE_RECEIPT);
  const receipt = provisioned && !absent(receiptPath) ? privateText(receiptPath, 1024) : null;
  if (receipt !== null) {
    const value = JSON.parse(receipt);
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'restored,revision,state' ||
      value.restored !== id ||
      value.state !== 'stopped' ||
      typeof value.revision !== 'string' ||
      !/^[a-f0-9]{64}$/.test(value.revision)
    )
      throw new Error('Invalid Node archive restore receipt');
  }
  const expected = [
    '.pockethost-node.json',
    'releases',
    ...(provisioned ? ['.pockethost-node-runtime.json'] : []),
    ...(receipt !== null ? [RESTORE_RECEIPT] : []),
  ].sort();
  if (readdirSync(folder).sort().join(',') !== expected.join(','))
    throw new Error('Unexpected Node backup project entries');
  return receipt;
}

function captureRelease(source: string, target: string, release: string) {
  const verified = readVerifiedNodeRelease(source, release);
  const dest = path.join(target, 'releases', release);
  mkdirSync(dest, { mode: 0o700 });
  for (const file of verified.sourceFiles) copyAttestedSourceFile(verified.folder, dest, file);
  for (const name of verified.sourceProofFiles)
    writeFileSync(
      path.join(dest, name),
      Buffer.from(privateText(path.join(verified.folder, name), 1024 * 1024)),
      { flag: 'wx', mode: 0o600 },
    );
  const copied = readVerifiedNodeRelease(target, release);
  if (
    JSON.stringify(copied.source) !== JSON.stringify(verified.source) ||
    JSON.stringify(copied.sourceFiles) !== JSON.stringify(verified.sourceFiles) ||
    JSON.stringify(copied.sourceProofFiles) !== JSON.stringify(verified.sourceProofFiles)
  )
    throw new Error('Detached Node source differs from verified release');
}

/** Use existing offline/retained admission, root and registry locks; no generated runtime files. */
export function backupNodeProject(options: {
  context: Context;
  id: string;
  archived: boolean;
  approved: boolean;
  state?: string;
  run?: Exec;
}) {
  const { context, id, archived } = options;
  const { root, serviceRoot, logRoot, registerFile, nodeDataRoot } = context;
  const state = options.state ?? projectBackupState();
  if (!/^node-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid Node backup identity');
  distinctRoots([root, root + '-retired', serviceRoot, logRoot, nodeDataRoot, state]);
  privateRoot(root);
  return createProjectBackup({
    id,
    state,
    approved: options.approved,
    ...(options.run ? { run: options.run } : {}),
    capture: async (payload) => {
      const lock = path.join(root, '.node-ports.lock');
      const fd = openSync(lock, 'wx', 0o600);
      try {
        const unlock = acquireStandaloneLifecycleLock(registerFile);
        try {
          const folder = archived
            ? path.join(root + '-retired', id, 'project')
            : path.join(root, id);
          const runtime = path.join(folder, '.pockethost-node-runtime.json');
          const provisioned = !absent(runtime);
          const draft = { ...context, kind: 'node' as const, pythonContainer: '' };
          const attest = () =>
            provisioned
              ? archived
                ? inspectProvisionedNodeArchive(context, id)
                : inspectStoppedProvisionedNode(context, id)
              : archived
                ? inspectDraftArchiveForDeletion(draft, id)
                : inspectActiveDraftForDeletion(draft, id);
          const proof = await attest();
          const marker = privateText(path.join(folder, '.pockethost-node.json'), 65536);
          const project = validateMarker(marker, id);
          const releases = readdirSync(path.join(folder, 'releases')).sort();
          const restoreReceipt = reviewNodeBackupEntries(folder, id, provisioned);
          const target = path.join(payload, 'project');
          mkdirSync(target, { mode: 0o700 });
          mkdirSync(path.join(target, 'releases'), { mode: 0o700 });
          writeFileSync(path.join(target, '.pockethost-node.json'), marker, {
            mode: 0o600,
            flag: 'wx',
          });
          if (provisioned)
            writeFileSync(
              path.join(target, '.pockethost-node-runtime.json'),
              privateText(runtime),
              { mode: 0o600, flag: 'wx' },
            );
          if (restoreReceipt !== null)
            writeFileSync(path.join(target, RESTORE_RECEIPT), restoreReceipt, {
              mode: 0o600,
              flag: 'wx',
            });
          for (const release of releases) captureRelease(folder, target, release);
          const scope = new NodeProjectDataScope(root, nodeDataRoot);
          const data = archived ? scope.inspectRetained(id) : scope.inspect(id);
          if (data.state === 'owned-private')
            new NodeProjectDataSnapshots(root, nodeDataRoot).stageOfflineData(
              id,
              path.join(payload, 'data'),
              archived,
            );
          if (
            reviewNodeBackupEntries(folder, id, provisioned) !== restoreReceipt ||
            (await attest()).revision !== proof.revision
          )
            throw new Error('Node project changed during backup capture');
          return {
            name: project.name,
            layout: archived ? 'archived' : 'active',
            releases,
            databaseConsistency:
              data.state === 'owned-private' ? 'standalone-images-checked' : 'not-applicable',
          };
        } finally {
          unlock();
        }
      } finally {
        try {
          releaseRecoveryLock(fd, lock);
        } finally {
          closeSync(fd);
        }
      }
    },
  });
}
