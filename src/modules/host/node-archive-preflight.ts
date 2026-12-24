import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import path from 'node:path';
import { lstatSync, readdirSync } from 'node:fs';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { NodeProjectHost, readVerifiedNodeRelease, validateMarker } from './node-project-host.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import {
  digest,
  nodeLogRun,
  runScript,
  type portFree,
  type readUnitStatusAsync,
} from './node-runit-probes.ts';
import { stored, RUNTIME_MARKER, UNIT_MARKER } from './node-runit-records.ts';
import { readRunitRegistry } from './termux-runit-registry.ts';
import { attestRetiredPythonSupervisors as attestRetiredSupervisors } from './python-project-retirement.ts';
import { nodeHostingUnitName } from '../../shared/node-hosting-projection.ts';
import { parseNodeRuntimeConfig } from '../../shared/node-runtime-config.ts';

type Options = {
  root: string;
  serviceRoot: string;
  logRoot: string;
  registerFile: string;
  nodeDataRoot: string;
};

function privateDirectory(folder: string) {
  checkedDirectory(folder);
  const proof = lstatSync(folder);
  if ((proof.mode & 0o077) !== 0) throw new Error('Unsafe retained Node directory');
  return proof;
}

/** Read-only admission. Legacy archives have no completion receipt: only
 * exact detached unit/source/data identities are eligible for further review.
 * No runtime registration or data move is performed here. */
function inspectProvisionedNode(options: Options, id: string, live: boolean, deletionOnly = false) {
  if (!/^node-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid Node archive identity');
  const { root, serviceRoot, logRoot, registerFile, nodeDataRoot } = options;
  const entry = path.join(root + '-retired', id);
  const name = nodeHostingUnitName(id);
  const folder = live ? path.join(root, id) : path.join(entry, 'project');
  const unit = live ? path.join(serviceRoot, name) : path.join(entry, 'unit');
  const logs = path.join(logRoot, name);
  for (const dir of [
    root,
    ...(live ? [] : [root + '-retired', entry]),
    folder,
    unit,
    logs,
    path.join(unit, 'log'),
  ])
    privateDirectory(dir);
  checkedDirectory(serviceRoot);
  checkedDirectory(logRoot);
  const registration = readRunitRegistry(registerFile).find((item) => item.name === name);
  if (
    !absent(path.join(folder, '.node-runtime.lock')) ||
    (live
      ? !absent(entry) || !registration || registration.target !== unit
      : !absent(path.join(root, id)) ||
        !absent(path.join(serviceRoot, name)) ||
        !!registration ||
        readdirSync(entry).sort().join(',') !== 'project,unit')
  )
    throw new Error('Node archive incomplete or identity collision');
  if (live && !absent(root + '-retired')) {
    privateDirectory(root + '-retired');
    if (readdirSync(root + '-retired').length >= 32)
      throw new Error('Node retirement capacity unavailable');
  }
  const project = validateMarker(
    privateText(path.join(folder, '.pockethost-node.json'), 65536),
    id,
  );
  const state = stored(privateText(path.join(folder, RUNTIME_MARKER)), id);
  // Failed-first-start archives have no active release to restore. Only the
  // deletion review may attest the exact retained candidate and detached unit.
  const failedCandidate =
    !live &&
    deletionOnly &&
    state.activeRelease === null &&
    state.lastGoodRelease === null &&
    (state.previousGoodRelease ?? null) === null &&
    project.candidateRelease !== null &&
    state.history.length > 0 &&
    state.history.every((event) => event.action === 'failed');
  const selectedRelease =
    state.activeRelease ?? (failedCandidate ? project.candidateRelease : null);
  if (
    state.desired !== 'stopped' ||
    state.process !== null ||
    state.recovery?.pending ||
    !selectedRelease
  )
    throw new Error('Node archive runtime not safely stopped');
  const releasesRoot = path.join(folder, 'releases');
  privateDirectory(releasesRoot);
  const releases = readdirSync(releasesRoot).sort();
  if (
    releases.length > 12 ||
    releases.some((release) => !/^r-[a-f0-9]{32}$/.test(release)) ||
    [
      project.candidateRelease,
      project.previousCandidate,
      state.activeRelease,
      state.lastGoodRelease,
      state.previousGoodRelease ?? null,
    ].some((release) => release !== null && !releases.includes(release))
  )
    throw new Error('Node archive release inventory changed');
  const verified = releases.map(
    (release) => [release, readVerifiedNodeRelease(folder, release)] as const,
  );
  const selected = verified.find(([release]) => release === selectedRelease)![1];
  const config = parseNodeRuntimeConfig(JSON.parse(selected.source.manifest));
  const dataScope = new NodeProjectDataScope(root, nodeDataRoot);
  const data = live ? dataScope.inspect(id) : dataScope.inspectRetained(id);
  if (
    config.persistentData &&
    (data.state !== 'owned-private' ||
      Object.values(data.categories).some((category) => category.directoryCount < 1))
  )
    throw new Error('Retained Node data storage incomplete');
  const environment = config.persistentData
    ? { ...config.environment, POCKETHOST_DATA_DIR: path.join(nodeDataRoot, id) }
    : config.environment;
  const marker = JSON.parse(privateText(path.join(unit, UNIT_MARKER)));
  const run = privateText(path.join(unit, 'run'));
  const log = privateText(path.join(unit, 'log/run'));
  if (
    marker.schema !== 1 ||
    marker.owner !== 'pockethost-node-runit' ||
    marker.projectId !== id ||
    marker.unit !== name ||
    marker.port !== state.port ||
    marker.readinessNonce !== state.readinessNonce ||
    (live && registration?.runSha256 !== marker.runDigest) ||
    digest(run) !== marker.runDigest ||
    digest(log) !== marker.logDigest ||
    log !== nodeLogRun(logs) ||
    run !==
      runScript(
        path.join(root, id, 'releases', selectedRelease),
        state.port,
        state.readinessNonce,
        environment,
        selected.entrypoint,
      ) ||
    privateText(path.join(unit, 'down'), 64) !== '' ||
    (lstatSync(path.join(unit, 'run')).mode & 0o111) === 0 ||
    (lstatSync(path.join(unit, 'log/run')).mode & 0o111) === 0
  )
    throw new Error('Retired Node unit identity changed');
  if (!live) attestRetiredSupervisors(unit);
  const active = new NodeProjectHost(root).list();
  const reserved = active.some((item) => {
    if (live && item.id === id) return false;
    const file = path.join(root, item.id, RUNTIME_MARKER);
    return !absent(file) && stored(privateText(file), item.id).port === state.port;
  });
  const stat = privateDirectory(folder);
  const revision = digest(
    JSON.stringify([
      project,
      state,
      marker,
      verified.map(([release, proof]) => [release, digest(proof.sourceRevisionEvidence)]),
      data,
      stat.dev,
      stat.ino,
      stat.mtimeMs,
      ...(live ? [registration, 'active'] : []),
    ]),
  );
  return {
    id,
    name: project.name,
    revision,
    port: state.port,
    portReserved: reserved,
    catalogFull: active.length >= HOSTING_INSTALLED_LIMIT,
    activeRelease: state.activeRelease,
    candidateRelease: project.candidateRelease,
    lastGoodRelease: state.lastGoodRelease,
    previousGoodRelease: state.previousGoodRelease ?? null,
    releases: releases.length,
    dataFiles: data.fileCount,
    dataBytes: data.totalBytes,
    state: 'attested-retained' as const,
  };
}

export function inspectProvisionedNodeArchive(options: Options, id: string) {
  return inspectProvisionedNode(options, id, false);
}

/** Retained-only deletion admission; never grants restore or execution. */
export function inspectRetiredNodeArchiveDeletion(options: Options, id: string) {
  return inspectProvisionedNode(options, id, false, true);
}

/** Read-only admission for a future archive-then-delete operation.
 * Active registry and stopped unit are proven independently. This is not a
 * delete approval: exact content inventory and detach readback remain required. */
export async function inspectStoppedProvisionedNode(
  options: Options & { free: typeof portFree; status: typeof readUnitStatusAsync },
  id: string,
) {
  const first = inspectProvisionedNode(options, id, true);
  const service = path.join(options.serviceRoot, nodeHostingUnitName(id));
  if (
    first.portReserved ||
    !(await options.status(service, performance.now() + 2000))?.startsWith('down: ') ||
    !(await options.free(first.port))
  )
    throw new Error('Node deletion requires verified stopped unit and unoccupied port');
  const current = inspectProvisionedNode(options, id, true);
  if (first.revision !== current.revision || current.portReserved)
    throw new Error('Node stopped project changed during review');
  return { ...current, state: 'attested-stopped' as const };
}
