import { lstatSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { stored as readNodeRuntime } from './node-runit-records.ts';
import { parsePythonRuntimeRecord } from './python-project-runtime-record.ts';

type Runtime = 'node' | 'python';
type ArchiveEntry = {
  id: string;
  kind: Runtime;
  name: string | null;
  createdAt: string | null;
  layout: 'draft' | 'provisioned' | 'unknown';
  state: 'retained' | 'needs-review';
};

function privateDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0)
    throw new Error('Untrusted archive directory');
}

function metadata(folder: string, id: string, kind: Runtime) {
  privateDirectory(folder);
  const marker = JSON.parse(privateText(path.join(folder, '.pockethost-' + kind + '.json'), 65536));
  if (
    marker.schema !== 1 ||
    marker.id !== id ||
    (kind === 'node' && marker.owner !== 'pockethost-node') ||
    typeof marker.name !== 'string' ||
    !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,59}$/u.test(marker.name) ||
    typeof marker.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(marker.createdAt))
  )
    throw new Error('Archive marker identity unverified');
  privateDirectory(path.join(folder, 'releases'));
  return { name: marker.name as string, createdAt: marker.createdAt as string };
}

function readEntry(activeRoot: string, root: string, id: string, kind: Runtime): ArchiveEntry {
  const unknown: ArchiveEntry = {
    id,
    kind,
    name: null,
    createdAt: null,
    layout: 'unknown',
    state: 'needs-review',
  };
  try {
    const folder = path.join(root, id);
    privateDirectory(folder);
    if (!absent(path.join(activeRoot, id))) return unknown;
    const entries = readdirSync(folder).sort().join(',');
    const draft = kind === 'python' && entries === '.pockethost-python.json,data,releases';
    const project = draft ? folder : path.join(folder, 'project');
    const info = metadata(project, id, kind);
    const runtimeFile = path.join(project, '.pockethost-' + kind + '-runtime.json');
    if (kind === 'node') {
      if (entries === 'project' && absent(runtimeFile))
        return { ...unknown, ...info, layout: 'draft', state: 'retained' };
      if (entries === 'project,unit' && !absent(runtimeFile)) {
        privateDirectory(path.join(folder, 'unit'));
        const runtime = readNodeRuntime(privateText(runtimeFile), id);
        if (runtime.desired === 'stopped' && runtime.process === null && !runtime.recovery?.pending)
          return { ...unknown, ...info, layout: 'provisioned', state: 'retained' };
      }
    } else {
      privateDirectory(path.join(project, 'data'));
      if (draft && absent(runtimeFile))
        return { ...unknown, ...info, layout: 'draft', state: 'retained' };
      if (entries === 'complete.json,logs,project,retirement.json,unit') {
        privateDirectory(path.join(folder, 'logs'));
        privateDirectory(path.join(folder, 'unit'));
        const complete = JSON.parse(privateText(path.join(folder, 'complete.json')));
        const receipt = JSON.parse(privateText(path.join(folder, 'retirement.json')));
        const runtime = parsePythonRuntimeRecord(privateText(runtimeFile), id);
        if (
          complete.archived === id &&
          receipt.schema === 1 &&
          receipt.id === id &&
          receipt.port === runtime.port &&
          receipt.activeRelease === runtime.selected &&
          runtime.phase === 'selected'
        )
          return { ...unknown, ...info, layout: 'provisioned', state: 'retained' };
      }
    }
    return { ...unknown, ...info };
  } catch {
    // One damaged/partial archive must not hide other retained entries.
    return unknown;
  }
}

/** Read-only projection of existing retirement layouts. "retained" describes
 * the catalog shape only, never restore permission or a verified backup.
 * Runtime/service/data ownership and complete release attestation remain
 * mandatory in the separate restore/delete workflows. No raw paths or files
 * leave this module, and no existing archive is migrated. */
export function listRetainedProjectArchives(activeRoot: string, kind: Runtime): ArchiveEntry[] {
  const root = kind === 'node' ? activeRoot + '-retired' : path.join(activeRoot, '.retired');
  if (absent(root)) return [];
  privateDirectory(activeRoot);
  privateDirectory(root);
  const ids = readdirSync(root).sort();
  if (ids.length > 256 || ids.some((id) => !new RegExp('^' + kind + '-[a-f0-9]{32}$').test(id)))
    throw new Error('Archive inventory requires review');
  return ids.map((id) => readEntry(activeRoot, root, id, kind));
}
