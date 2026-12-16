import { constants, copyFileSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { absent, privateText } from './node-runit-storage.ts';
import { distinctRoots, privateRoot } from './hosting-deletion-tree.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import {
  inspectActiveDraftForDeletion,
  inspectDraftArchiveForDeletion,
} from './hosting-draft-restore.ts';
import {
  inspectProvisionedPythonArchive,
  inspectStoppedProvisionedPython,
} from './python-archive-preflight.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { parsePythonRuntimeRecord } from './python-project-runtime-record.ts';
import { stageOfflinePythonData } from './python-data-snapshot.ts';
import { createProjectBackup, projectBackupState } from './hosting-project-backup.ts';
import type { Exec } from './termux-admin.ts';

type Context = Parameters<typeof inspectStoppedProvisionedPython>[0];

function captureRelease(
  projects: PythonProjectHost,
  id: string,
  source: string,
  target: string,
  release: string,
  container: string,
) {
  const info = projects.inspectRelease(id, release, container);
  if (info.preparation === 'unknown') throw new Error('Python release preparation unverified');
  const from = path.join(source, 'releases', release);
  const to = path.join(target, 'releases', release);
  mkdirSync(to, { mode: 0o700 });
  mkdirSync(path.join(to, 'source'), { mode: 0o700 });
  for (const name of ['.pockethost-python-source.json', 'environment.json']) {
    writeFileSync(path.join(to, name), privateText(path.join(from, name), 2 * 1024 * 1024), {
      mode: 0o600,
      flag: 'wx',
    });
  }
  for (const name of info.files) {
    const file = path.join(from, 'source', name);
    const stat = lstatSync(file);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid?.() ||
      (stat.mode & 0o077) !== 0 ||
      stat.size > 8 * 1024 * 1024
    )
      throw new Error('Unsafe Python backup source');
    const destination = path.join(to, 'source', name);
    mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    copyFileSync(file, destination, constants.COPYFILE_EXCL);
  }
  return info;
}

/** Use existing offline and retained proof, preserve declarations and data.
 * Reproducible preparation is excluded; restored releases require preparation. */
export function backupPythonProject(options: {
  context: Context;
  id: string;
  archived: boolean;
  approved: boolean;
  state?: string;
  run?: Exec;
}) {
  const { context, id, archived } = options;
  const { root, serviceRoot, logRoot, registerFile, container } = context;
  const state = options.state ?? projectBackupState();
  if (!/^python-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid Python backup identity');
  distinctRoots([root, serviceRoot, logRoot, state]);
  privateRoot(root);
  return createProjectBackup({
    id,
    state,
    approved: options.approved,
    ...(options.run ? { run: options.run } : {}),
    capture: async (payload) => {
      const rootUnlock = acquireStandaloneLifecycleLock(path.join(root, '.pockethost-python.json'));
      try {
        const registryUnlock = acquireStandaloneLifecycleLock(registerFile);
        try {
          const archive = path.join(root, '.retired');
          const entry = archived ? path.join(archive, id) : path.join(root, id);
          const retained = archived && !absent(path.join(entry, 'project'));
          const folder = retained ? path.join(entry, 'project') : entry;
          const runtime = path.join(folder, '.pockethost-python-runtime.json');
          const provisioned = !absent(runtime);
          const draft = { ...context, kind: 'python' as const, pythonContainer: container };
          const attest = () =>
            provisioned
              ? archived
                ? inspectProvisionedPythonArchive(context, id)
                : inspectStoppedProvisionedPython(context, id)
              : archived
                ? inspectDraftArchiveForDeletion(draft, id)
                : inspectActiveDraftForDeletion(draft, id);
          const proof = await attest();
          const projects = retained
            ? new PythonProjectHost(root, id)
            : new PythonProjectHost(archived ? archive : root);
          const project = projects.inspect(id);
          const releases = projects.releaseIds(id);
          const target = path.join(payload, 'project', id);
          mkdirSync(path.join(target, 'releases'), { recursive: true, mode: 0o700 });
          mkdirSync(path.join(target, 'data'), { mode: 0o700 });
          const marker = privateText(path.join(folder, '.pockethost-python.json'));
          writeFileSync(path.join(target, '.pockethost-python.json'), marker, {
            mode: 0o600,
            flag: 'wx',
          });
          const staged = new PythonProjectHost(path.join(payload, 'project'));
          const originals = releases.map((release) =>
            captureRelease(projects, id, folder, target, release, container),
          );
          for (const original of originals) {
            const copied = staged.inspectRelease(id, original.id, container);
            if (
              JSON.stringify(copied) !==
              JSON.stringify({ ...original, preparation: 'not-prepared' })
            )
              throw new Error('Detached Python release differs from source');
          }
          if (provisioned) {
            const raw = privateText(runtime);
            const record = parsePythonRuntimeRecord(raw, id);
            const spec = projects.launchSpec(id, record.selected, record.port, container);
            stageOfflinePythonData(spec, record.dataDirectories, path.join(target, 'data'));
            writeFileSync(path.join(target, '.pockethost-python-runtime.json'), raw, {
              mode: 0o600,
              flag: 'wx',
            });
          }
          if ((await attest()).revision !== proof.revision)
            throw new Error('Python project changed during backup capture');
          return {
            name: project.name,
            layout: archived ? 'archived' : 'active',
            releases,
            databaseConsistency: provisioned ? 'not-checked' : 'not-applicable',
          };
        } finally {
          registryUnlock();
        }
      } finally {
        rootUnlock();
      }
    },
  });
}
