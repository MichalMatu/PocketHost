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
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import { NodeProjectDataSnapshots } from './node-project-data-snapshot.ts';
import { createProjectBackup, projectBackupState } from './hosting-project-backup.ts';
import type { Exec } from './termux-admin.ts';

type Context = Parameters<typeof inspectStoppedProvisionedNode>[0];

function captureRelease(source: string, target: string, release: string) {
  const verified = readVerifiedNodeRelease(source, release);
  const { extraFiles, assetFiles } = verified.source;
  const names = [
    'package.json',
    'package-lock.json',
    'server.mjs',
    '.pockethost-node-source.json',
    ...(extraFiles ? ['.pockethost-node-extra-files.json'] : []),
    ...(assetFiles ? ['.pockethost-node-asset-files.json'] : []),
    ...Object.keys(extraFiles ?? {}),
    ...Object.keys(assetFiles ?? {}),
  ];
  const dest = path.join(target, 'releases', release);
  mkdirSync(dest, { mode: 0o700 });
  for (const name of names) {
    const file = path.join(dest, name);
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const bytes =
      assetFiles?.[name] !== undefined
        ? Buffer.from(assetFiles[name], 'base64')
        : Buffer.from(privateText(path.join(verified.folder, name), 1024 * 1024));
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  }
  if (
    JSON.stringify(readVerifiedNodeRelease(target, release).source) !==
    JSON.stringify(verified.source)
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
          const expected = [
            '.pockethost-node.json',
            'releases',
            ...(provisioned ? ['.pockethost-node-runtime.json'] : []),
          ].sort();
          if (readdirSync(folder).sort().join(',') !== expected.join(','))
            throw new Error('Unexpected Node backup project entries');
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
          for (const release of releases) captureRelease(folder, target, release);
          const scope = new NodeProjectDataScope(root, nodeDataRoot);
          const data = archived ? scope.inspectRetained(id) : scope.inspect(id);
          if (data.state === 'owned-private')
            new NodeProjectDataSnapshots(root, nodeDataRoot).stageOfflineData(
              id,
              path.join(payload, 'data'),
              archived,
            );
          if ((await attest()).revision !== proof.revision)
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
