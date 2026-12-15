import path from 'node:path';
import { lstatSync, readdirSync } from 'node:fs';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { digest } from './node-runit-probes.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { parsePythonRuntimeRecord } from './python-project-runtime-record.ts';
import {
  attestRetiredPythonSupervisors,
  originalPythonSpec,
  verifyArchiveReleases,
} from './python-project-retirement.ts';
import { inspectPythonProjectData } from './python-project-data.ts';
import { PYTHON_ARCHIVE_INTENT, PYTHON_SWITCH_INTENT } from './python-runit-unit.ts';
import { readRunitRegistry } from './termux-runit-registry.ts';
import { readRecoveryRecord } from '../../shared/hosting-recovery-record.ts';

type Options = {
  root: string;
  serviceRoot: string;
  logRoot: string;
  registerFile: string;
  container: string;
};

function privateDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0)
    throw new Error('Unsafe retained Python directory');
}

/** Read-only admission evidence, not permission to move data or recreate a unit.
 * Verify the original launch identity while reading source and data in place. */
export function inspectProvisionedPythonArchive(options: Options, id: string) {
  if (!/^python-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid Python archive identity');
  const { root, serviceRoot, logRoot, registerFile, container } = options;
  const target = path.join(root, id);
  const archives = path.join(root, '.retired');
  const entry = path.join(archives, id);
  const folder = path.join(entry, 'project');
  const unit = path.join(entry, 'unit');
  for (const dir of [root, archives, entry, folder, unit, path.join(entry, 'logs')])
    privateDirectory(dir);
  checkedDirectory(serviceRoot);
  checkedDirectory(logRoot);
  if (
    !absent(target) ||
    !absent(path.join(serviceRoot, id)) ||
    !absent(path.join(logRoot, id)) ||
    readRunitRegistry(registerFile).some((item) => item.name === id) ||
    readdirSync(entry).sort().join(',') !== 'complete.json,logs,project,retirement.json,unit'
  )
    throw new Error('Python archive incomplete or identity collision');
  const complete = JSON.parse(privateText(path.join(entry, 'complete.json')));
  const receipt = JSON.parse(privateText(path.join(entry, 'retirement.json')));
  const state = parsePythonRuntimeRecord(
    privateText(path.join(folder, '.pockethost-python-runtime.json')),
    id,
  );
  const record = JSON.parse(privateText(path.join(unit, '.pockethost-python-unit.json')));
  const archivedLaunch = privateText(path.join(unit, 'python-launch.json'), 256 * 1024);
  if (
    complete.archived !== id ||
    receipt.schema !== 1 ||
    receipt.id !== id ||
    receipt.port !== state.port ||
    receipt.activeRelease !== state.selected ||
    state.phase !== 'selected' ||
    JSON.stringify(receipt.unit) !== JSON.stringify(record) ||
    record.schema !== 1 ||
    record.owner !== 'pockethost-python-runit' ||
    record.name !== id ||
    record.configDigest !== state.digest ||
    receipt.registration?.name !== id ||
    receipt.registration?.target !== path.join(serviceRoot, id) ||
    receipt.registration?.runSha256 !== record.runDigest ||
    digest(archivedLaunch) !== state.digest ||
    digest(privateText(path.join(unit, 'run'))) !== record.runDigest ||
    digest(privateText(path.join(unit, 'log/run'))) !== record.logDigest ||
    privateText(path.join(unit, 'down'), 64) !== '' ||
    privateText(path.join(unit, PYTHON_ARCHIVE_INTENT)) !== state.digest + '\n' ||
    !absent(path.join(unit, PYTHON_SWITCH_INTENT)) ||
    !absent(path.join(unit, 'python-session.jsonl')) ||
    !absent(path.join(unit, '.h3-standalone-lifecycle.lock')) ||
    !absent(path.join(folder, '.h3-standalone-lifecycle.lock'))
  )
    throw new Error('Python retirement receipt or unit identity changed');
  const lifecycleFile = path.join(unit, 'python-lifecycle.json');
  if (!absent(lifecycleFile)) {
    const lifecycle = JSON.parse(privateText(lifecycleFile, 4096));
    const recovery = readRecoveryRecord(lifecycle.recovery, 'stopped');
    if (
      lifecycle.digest !== state.digest ||
      lifecycle.phase !== 'stopped' ||
      lifecycle.proof !== null ||
      recovery.desired !== 'stopped' ||
      recovery.pending
    )
      throw new Error('Python retained lifecycle not safely stopped');
  }
  attestRetiredPythonSupervisors(unit);
  const projects = new PythonProjectHost(root, id);
  const project = projects.inspect(id);
  if (receipt.candidateRelease !== project.candidateRelease)
    throw new Error('Python archive candidate changed');
  verifyArchiveReleases(projects, folder, id, container, state.port, [
    state.selected, state.lastGood, state.previousGood, project.candidateRelease,
  ], target);
  const spec = projects.launchSpec(id, state.selected, state.port, container);
  if (digest(JSON.stringify(originalPythonSpec(spec, folder, target)) + '\n') !== state.digest)
    throw new Error('Python archived launch plan changed');
  const data = inspectPythonProjectData(spec, state.dataDirectories);
  // Bind approval to the reviewed catalog and file identities, not to an
  // unbounded reread of mutable database contents. The restore moves inodes.
  const identity = (file: string) => {
    const stat = lstatSync(file);
    return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs];
  };
  const revision = digest(JSON.stringify([
    project, state, receipt, record,
    absent(lifecycleFile) ? null : privateText(lifecycleFile, 4096),
    projects.releaseIds(id).map((release) => [
      release,
      digest(privateText(path.join(folder, 'releases', release, '.pockethost-python-source.json'), 2 * 1024 * 1024)),
    ]),
    data.files.map((file) => [file.path, identity(path.join(folder, 'data', file.path))]),
    data.directories,
    identity(folder),
    identity(path.join(entry, 'logs')),
  ]));
  const active = new PythonProjectHost(root).list();
  const reserved = active.some((item) => {
    const file = path.join(root, item.id, '.pockethost-python-runtime.json');
    if (absent(file)) return false;
    return parsePythonRuntimeRecord(privateText(file), item.id).port === state.port;
  });
  return {
    id,
    name: project.name,
    revision,
    port: state.port,
    portReserved: reserved,
    catalogFull: active.length >= 8,
    activeRelease: state.selected,
    candidateRelease: project.candidateRelease,
    lastGoodRelease: state.lastGood,
    previousGoodRelease: state.previousGood,
    releases: projects.releaseIds(id).length,
    dataFiles: data.files.length,
    dataBytes: data.totalBytes,
    state: 'attested-retained' as const,
  };
}
