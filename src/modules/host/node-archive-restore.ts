import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { absent, checkedDirectory, privateText, atomic } from './node-runit-storage.ts';
import {
  digest,
  nodeLogRun,
  pollOwnedNode,
  runScript,
  type portFree,
  type readUnitStatusAsync,
} from './node-runit-probes.ts';
import { stored, RUNTIME_MARKER, UNIT_MARKER } from './node-runit-records.ts';
import { NodeProjectHost, readVerifiedNodeRelease } from './node-project-host.ts';
import { NodeProjectDataScope } from './node-project-data-scope.ts';
import { inspectProvisionedNodeArchive } from './node-archive-preflight.ts';
import { verifyRetiredHostingUnitTree } from './hosting-retired-unit.ts';
import { acquireStandaloneLifecycleLock, releaseRecoveryLock } from './termux-file-attestation.ts';
import { readRunitRegistry, MAX_MANAGED } from './termux-runit-registry.ts';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import { parseNodeRuntimeConfig } from '../../shared/node-runtime-config.ts';

type Options = Parameters<typeof inspectProvisionedNodeArchive>[0] & {
  free: typeof portFree;
  status: typeof readUnitStatusAsync;
};

function privateDirectory(folder: string) {
  checkedDirectory(folder);
  const proof = lstatSync(folder);
  if ((proof.mode & 0o077) !== 0) throw new Error('Unsafe retained Node directory');
  return proof;
}

/** Same-ID stopped restore. Existing data/log paths remain untouched.
 * No process launch, package preparation, backup mutation or implicit publication.
 * A durable intent fences partial restoration; only generated metadata is removed. */
export async function restoreProvisionedNodeArchive(
  options: Options,
  id: string,
  approval: unknown,
) {
  const { root, serviceRoot, logRoot, registerFile, nodeDataRoot, free, status } = options;
  privateDirectory(root);
  const lock = path.join(root, '.node-ports.lock');
  const fd = openSync(lock, 'wx', 0o600);
  try {
    const registryUnlock = acquireStandaloneLifecycleLock(registerFile);
    try {
      const review = () => inspectProvisionedNodeArchive(options, id);
      const first = review();
      if (
        !approval ||
        typeof approval !== 'object' ||
        Array.isArray(approval) ||
        Object.keys(approval).sort().join(',') !== 'approved,expectedRevision' ||
        !('approved' in approval) ||
        approval.approved !== true ||
        !('expectedRevision' in approval) ||
        approval.expectedRevision !== first.revision
      )
        throw new Error('Node archive approval changed');
      if (
        first.portReserved ||
        first.catalogFull ||
        readRunitRegistry(registerFile).length >= MAX_MANAGED ||
        !(await free(first.port))
      )
        throw new Error('Node archive port or catalog unavailable');
      const current = review();
      if (current.revision !== first.revision || current.portReserved || current.catalogFull)
        throw new Error('Node archive changed before restore');
      const entry = path.join(root + '-retired', id);
      const folder = path.join(entry, 'project');
      const target = path.join(root, id);
      const oldUnit = path.join(entry, 'unit');
      const state = stored(privateText(path.join(folder, RUNTIME_MARKER)), id);
      if (!state.activeRelease) throw new Error('Node archive release unavailable');
      const service = path.join(serviceRoot, state.unit);
      const logs = path.join(logRoot, state.unit);
      const logProof = privateDirectory(logs);
      const projectProof = privateDirectory(folder);
      verifyRetiredHostingUnitTree(oldUnit, [UNIT_MARKER]);
      if (projectProof.dev !== lstatSync(root).dev || !absent(target) || !absent(service))
        throw new Error('Node archive restore destination changed');
      const selected = readVerifiedNodeRelease(folder, state.activeRelease);
      const config = parseNodeRuntimeConfig(JSON.parse(selected.source.manifest));
      const data = new NodeProjectDataScope(root, nodeDataRoot).inspectRetained(id);
      const environment = config.persistentData
        ? { ...config.environment, POCKETHOST_DATA_DIR: path.join(nodeDataRoot, id) }
        : config.environment;
      const run = runScript(
        path.join(target, 'releases', state.activeRelease),
        state.port,
        state.readinessNonce,
        environment,
        selected.entrypoint,
      );
      const log = nodeLogRun(logs);
      const marker = {
        schema: 1,
        owner: 'pockethost-node-runit',
        projectId: id,
        unit: state.unit,
        port: state.port,
        readinessNonce: state.readinessNonce,
        runDigest: digest(run),
        logDigest: digest(log),
      };
      if (
        run !== privateText(path.join(oldUnit, 'run')) ||
        log !== privateText(path.join(oldUnit, 'log/run'))
      )
        throw new Error('Node archived launch identity changed');
      const intent = path.join(entry, 'restore-intent.json');
      writeFileSync(intent, JSON.stringify({ id, revision: first.revision }) + '\n', {
        flag: 'wx',
        mode: 0o600,
        flush: true,
      });
      const stage = path.join(serviceRoot, '.node-restore-' + randomUUID());
      mkdirSync(stage, { mode: 0o700 });
      mkdirSync(path.join(stage, 'log'), { mode: 0o700 });
      const write = (name: string, value: string, mode = 0o600) =>
        writeFileSync(path.join(stage, name), value, { flag: 'wx', mode });
      write('down', '');
      write('run', run, 0o700);
      write('log/run', log, 0o700);
      write(UNIT_MARKER, JSON.stringify(marker) + '\n');
      if (!absent(service)) throw new Error('Node restore service appeared');
      renameSync(stage, service);
      const admin = new TermuxServiceAdmin(serviceRoot, registerFile);
      admin.registerProvisioned(state.unit, { target: service, runSha256: marker.runDigest });
      const verifyStopped = () => {
        checkedDirectory(service);
        return (
          admin.isRegistered(state.unit) &&
          privateText(path.join(service, 'down'), 64) === '' &&
          digest(privateText(path.join(service, 'run'))) === marker.runDigest &&
          digest(privateText(path.join(service, 'log/run'))) === marker.logDigest &&
          JSON.stringify(JSON.parse(privateText(path.join(service, UNIT_MARKER)))) ===
            JSON.stringify(marker)
        );
      };
      const stopped = await pollOwnedNode(
        async (deadline) =>
          (await status(service, deadline))?.startsWith('down:') &&
          (await free(state.port)) &&
          verifyStopped()
            ? true
            : null,
        120,
        30000,
      );
      if (!stopped) throw new Error('Restored Node unit stopped readback unconfirmed');
      const afterLogs = privateDirectory(logs);
      const afterProject = privateDirectory(folder);
      if (
        afterLogs.ino !== logProof.ino ||
        afterLogs.dev !== logProof.dev ||
        afterProject.ino !== projectProof.ino ||
        afterProject.dev !== projectProof.dev ||
        !absent(target) ||
        !verifyStopped() ||
        JSON.stringify(new NodeProjectDataScope(root, nodeDataRoot).inspectRetained(id)) !==
          JSON.stringify(data)
      )
        throw new Error('Node retained identity changed');
      readVerifiedNodeRelease(folder, state.activeRelease);
      verifyRetiredHostingUnitTree(oldUnit, [UNIT_MARKER]);
      if (readdirSync(entry).sort().join(',') !== 'project,restore-intent.json,unit')
        throw new Error('Node archive cleanup requires reconciliation');
      // Old unit is generated metadata only; preserve source and all user data.
      rmSync(oldUnit, { recursive: true, force: false });
      renameSync(folder, target);
      const moved = privateDirectory(target);
      if (!absent(folder) || moved.ino !== projectProof.ino || moved.dev !== projectProof.dev)
        throw new Error('Node project move unconfirmed');
      const projects = new NodeProjectHost(root);
      if (
        projects.inspect(id).id !== id ||
        JSON.stringify(stored(privateText(path.join(target, RUNTIME_MARKER)), id)) !==
          JSON.stringify(state)
      )
        throw new Error('Node restored catalog readback unconfirmed');
      const result = { restored: id, state: 'stopped' as const, revision: first.revision };
      atomic(target, '.pockethost-node-restore.json', JSON.stringify(result) + '\n');
      privateText(intent);
      unlinkSync(intent);
      rmdirSync(entry);
      if (!absent(entry)) throw new Error('Node restore archive cleanup unconfirmed');
      return result;
    } finally {
      registryUnlock();
    }
  } finally {
    try {
      releaseRecoveryLock(fd, lock);
    } finally {
      closeSync(fd);
    }
  }
}
