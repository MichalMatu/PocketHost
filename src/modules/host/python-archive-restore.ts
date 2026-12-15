import path from 'node:path';
import { lstatSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync } from 'node:fs';
import { absent, atomic, checkedDirectory, privateText } from './node-runit-storage.ts';
import { digest, pollOwnedNode, type portFree, type readUnitStatusAsync } from './node-runit-probes.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { PythonRunitUnit, PYTHON_ARCHIVE_INTENT } from './python-runit-unit.ts';
import { inspectProvisionedPythonArchive } from './python-archive-preflight.ts';
import { attestRetiredPythonSupervisors } from './python-project-retirement.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import { parsePythonRuntimeRecord } from './python-project-runtime-record.ts';
import { inspectPythonProjectData } from './python-project-data.ts';
import { readRunitRegistry } from './termux-runit-registry.ts';

type Options = Parameters<typeof inspectProvisionedPythonArchive>[0] & {
  units: PythonRunitUnit;
  free: typeof portFree;
  status: typeof readUnitStatusAsync;
};

function privateDirectory(folder: string) {
  checkedDirectory(folder);
  const proof = lstatSync(folder);
  if ((proof.mode & 0o077) !== 0) throw new Error('Unsafe retained Python directory');
  return proof;
}

/** Generated unit metadata only. Never traverse a project, log or backup tree.
 * Unknown legacy supervisor artifacts block cleanup before any move. */
function verifyRetiredUnitTree(unit: string) {
  privateDirectory(unit);
  const walk = (folder: string, allowed: ReadonlySet<string>, fifo: boolean) => {
    privateDirectory(folder);
    for (const name of readdirSync(folder)) {
      if (!allowed.has(name)) throw new Error('Unexpected retired Python unit artifact');
      const file = path.join(folder, name);
      const stat = lstatSync(file);
      if (stat.uid !== process.getuid?.() || stat.nlink !== 1 || stat.isSymbolicLink() ||
          (!stat.isFile() && !(fifo && stat.isFIFO())))
        throw new Error('Unsafe retired Python unit artifact');
    }
  };
  const supervisor = new Set(['ok', 'control', 'lock', 'pid', 'status', 'stat']);
  const top = new Set(['down', 'run', 'python-launch.json', '.pockethost-python-unit.json',
    PYTHON_ARCHIVE_INTENT, 'python-lifecycle.json', 'log', 'supervise']);
  for (const name of readdirSync(unit))
    if (!top.has(name)) throw new Error('Unexpected retired Python unit artifact');
  for (const name of [...top].filter((name) => !['log', 'supervise'].includes(name))) {
    const file = path.join(unit, name);
    if (!absent(file)) privateText(file, 256 * 1024);
  }
  const log = path.join(unit, 'log');
  privateDirectory(log);
  if (readdirSync(log).sort().join(',') !== 'run,supervise')
    throw new Error('Unexpected retired Python log unit artifact');
  privateText(path.join(log, 'run'));
  walk(path.join(unit, 'supervise'), supervisor, true);
  walk(path.join(log, 'supervise'), supervisor, true);
  attestRetiredPythonSupervisors(unit);
}

/** Restore only the same verified ID/port. The retained wrapper remains an
 * existing lifecycle fence until stopped readback and generated unit cleanup.
 * Never call provisioning initialization, start, data preparation or backup. */
export async function restoreProvisionedPythonArchive(options: Options, id: string, approval: unknown) {
  const { root, serviceRoot, logRoot, registerFile, container, units, free, status } = options;
  const rootUnlock = acquireStandaloneLifecycleLock(path.join(root, '.pockethost-python.json'));
  try {
    const registryUnlock = acquireStandaloneLifecycleLock(registerFile);
    try {
      const review = () => inspectProvisionedPythonArchive(options, id);
      const first = review();
      if (
        !approval || typeof approval !== 'object' || Array.isArray(approval) ||
        Object.keys(approval).sort().join(',') !== 'approved,expectedRevision' ||
        !('approved' in approval) || approval.approved !== true ||
        !('expectedRevision' in approval) || approval.expectedRevision !== first.revision
      ) throw new Error('Python archive approval changed');
      if (first.portReserved || first.catalogFull || !(await free(first.port)))
        throw new Error('Python archive port or catalog unavailable');
      const current = review();
      if (current.revision !== first.revision || current.portReserved || current.catalogFull)
        throw new Error('Python archive changed before restore');
      const entry = path.join(root, '.retired', id);
      const folder = path.join(entry, 'project');
      const target = path.join(root, id);
      const oldUnit = path.join(entry, 'unit');
      const oldLogs = path.join(entry, 'logs');
      const service = path.join(serviceRoot, id);
      verifyRetiredUnitTree(oldUnit);
      const lifecycleFile = path.join(oldUnit, 'python-lifecycle.json');
      const lifecycle = absent(lifecycleFile) ? null : privateText(lifecycleFile, 4096);
      const proof = privateDirectory(folder);
      const logsProof = privateDirectory(oldLogs);
      if (proof.dev !== lstatSync(root).dev || logsProof.dev !== lstatSync(logRoot).dev ||
          !absent(target) || !absent(service) || !absent(path.join(logRoot, id)))
        throw new Error('Python archive restore destination changed');
      renameSync(folder, target);
      const moved = privateDirectory(target);
      if (!absent(folder) || moved.ino !== proof.ino || moved.dev !== proof.dev)
        throw new Error('Python archive project move unconfirmed');
      const projects = new PythonProjectHost(root);
      const state = parsePythonRuntimeRecord(privateText(path.join(target, '.pockethost-python-runtime.json')), id);
      const spec = projects.launchSpec(id, state.selected, state.port, container);
      const verifyCandidate = () => {
        if (digest(JSON.stringify(projects.launchSpec(id, state.selected, state.port, container)) + '\n') !== state.digest)
          throw new Error('Restored Python release identity changed');
        inspectPythonProjectData(spec, state.dataDirectories);
      };
      verifyCandidate();
      const recreated = units.provision(id, spec, verifyCandidate, { logs: oldLogs, lifecycle });
      const stopped = await pollOwnedNode(async (deadline) => {
        if (
          !(await status(service, deadline))?.startsWith('down:') ||
          !(await free(state.port)) ||
          !absent(path.join(service, 'python-session.jsonl'))
        ) return null;
        return units.verify(id).configDigest === state.digest ? true : null;
      }, 20, 5000);
      if (!stopped || recreated.configDigest !== state.digest ||
          !readRunitRegistry(registerFile).some((item) => item.name === id && item.target === service && item.runSha256 === recreated.runDigest))
        throw new Error('Restored Python unit stopped readback unconfirmed');
      const restoredLogs = privateDirectory(path.join(logRoot, id));
      if (!absent(oldLogs) || restoredLogs.ino !== logsProof.ino || restoredLogs.dev !== logsProof.dev)
        throw new Error('Restored Python log identity changed');
      verifyCandidate();
      const result = { restored: id, state: 'stopped' as const, revision: first.revision };
      // Retain one bounded operation receipt, not obsolete supervisor trees.
      atomic(target, '.pockethost-python-restore.json', JSON.stringify(result) + '\n');
      verifyRetiredUnitTree(oldUnit);
      if (readdirSync(entry).sort().join(',') !== 'complete.json,retirement.json,unit')
        throw new Error('Python archive cleanup requires reconciliation');
      privateText(path.join(entry, 'complete.json'));
      privateText(path.join(entry, 'retirement.json'));
      rmSync(oldUnit, { recursive: true, force: false });
      unlinkSync(path.join(entry, 'complete.json'));
      unlinkSync(path.join(entry, 'retirement.json'));
      rmdirSync(entry);
      if (!absent(entry) || projects.inspect(id).id !== id)
        throw new Error('Python archive catalog readback unconfirmed');
      return result;
    } finally { registryUnlock(); }
  } finally { rootUnlock(); }
}
