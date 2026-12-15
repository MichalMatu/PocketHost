import path from 'node:path';
import { lstatSync, readdirSync } from 'node:fs';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { NodeProjectHost, readVerifiedNodeRelease, validateMarker } from './node-project-host.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import { digest, nodeLogRun, runScript } from './node-runit-probes.ts';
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
export function inspectProvisionedNodeArchive(options: Options, id: string) {
  if (!/^node-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid Node archive identity');
  const { root, serviceRoot, logRoot, registerFile, nodeDataRoot } = options;
  const entry = path.join(root + '-retired', id);
  const folder = path.join(entry, 'project');
  const unit = path.join(entry, 'unit');
  const name = nodeHostingUnitName(id);
  const logs = path.join(logRoot, name);
  for (const dir of [root, root + '-retired', entry, folder, unit, logs, path.join(unit, 'log')])
    privateDirectory(dir);
  checkedDirectory(serviceRoot);
  checkedDirectory(logRoot);
  if (
    !absent(path.join(root, id)) ||
    !absent(path.join(serviceRoot, name)) ||
    readRunitRegistry(registerFile).some((item) => item.name === name) ||
    readdirSync(entry).sort().join(',') !== 'project,unit' ||
    !absent(path.join(folder, '.node-runtime.lock'))
  ) throw new Error('Node archive incomplete or identity collision');
  const project = validateMarker(privateText(path.join(folder, '.pockethost-node.json'), 65536), id);
  const state = stored(privateText(path.join(folder, RUNTIME_MARKER)), id);
  if (state.desired !== 'stopped' || state.process !== null || state.recovery?.pending ||
      !state.activeRelease)
    throw new Error('Node archive runtime not safely stopped');
  const releasesRoot = path.join(folder, 'releases');
  privateDirectory(releasesRoot);
  const releases = readdirSync(releasesRoot).sort();
  if (releases.length > 12 || releases.some((release) => !/^r-[a-f0-9]{32}$/.test(release)) ||
      [project.candidateRelease, project.previousCandidate, state.activeRelease,
       state.lastGoodRelease, state.previousGoodRelease ?? null]
        .some((release) => release !== null && !releases.includes(release)))
    throw new Error('Node archive release inventory changed');
  const verified = releases.map((release) => [release, readVerifiedNodeRelease(folder, release)] as const);
  const selected = verified.find(([release]) => release === state.activeRelease)![1];
  const config = parseNodeRuntimeConfig(JSON.parse(selected.source.manifest));
  const data = new NodeProjectDataScope(root, nodeDataRoot).inspectRetained(id);
  if (config.persistentData && (data.state !== 'owned-private' ||
      Object.values(data.categories).some((category) => category.directoryCount < 1)))
    throw new Error('Retained Node data storage incomplete');
  const environment = config.persistentData
    ? { ...config.environment, POCKETHOST_DATA_DIR: path.join(nodeDataRoot, id) }
    : config.environment;
  const marker = JSON.parse(privateText(path.join(unit, UNIT_MARKER)));
  const run = privateText(path.join(unit, 'run'));
  const log = privateText(path.join(unit, 'log/run'));
  if (
    marker.schema !== 1 || marker.owner !== 'pockethost-node-runit' ||
    marker.projectId !== id || marker.unit !== name || marker.port !== state.port ||
    marker.readinessNonce !== state.readinessNonce ||
    digest(run) !== marker.runDigest ||
    digest(log) !== marker.logDigest || log !== nodeLogRun(logs) ||
    run !== runScript(path.join(root, id, 'releases', state.activeRelease), state.port,
      state.readinessNonce, environment) ||
    privateText(path.join(unit, 'down'), 64) !== '' ||
    (lstatSync(path.join(unit, 'run')).mode & 0o111) === 0 ||
    (lstatSync(path.join(unit, 'log/run')).mode & 0o111) === 0
  ) throw new Error('Retired Node unit identity changed');
  attestRetiredSupervisors(unit);
  const active = new NodeProjectHost(root).list();
  const reserved = active.some((item) => {
    const file = path.join(root, item.id, RUNTIME_MARKER);
    return !absent(file) && stored(privateText(file), item.id).port === state.port;
  });
  const stat = privateDirectory(folder);
  const revision = digest(JSON.stringify([
    project, state, marker, verified.map(([release, proof]) => [release, digest(JSON.stringify(proof.source))]),
    data, stat.dev, stat.ino, stat.mtimeMs,
  ]));
  return {
    id, name: project.name, revision, port: state.port, portReserved: reserved,
    catalogFull: active.length >= 8, activeRelease: state.activeRelease,
    candidateRelease: project.candidateRelease, lastGoodRelease: state.lastGoodRelease,
    previousGoodRelease: state.previousGoodRelease ?? null, releases: releases.length,
    dataFiles: data.fileCount, dataBytes: data.totalBytes,
    state: 'attested-retained' as const,
  };
}
