import { closeSync, openSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { NodeProjectDataSnapshots } from './node-project-data-snapshot.ts';
import { RUNTIME_MARKER, stored } from './node-runit-records.ts';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import type { NodeRunitHost } from './node-runit-host.ts';

type RuntimeStatus = Pick<ReturnType<NodeRunitHost['status']>, 'state' | 'desired' | 'port'>;

import type { NodeProjectDataScope } from './node-project-data-scope.ts';

/** Use the same port and runtime locks as deployment; no runtime operation is implied. */
export function provisionOfflineNodeData(
  scope: NodeProjectDataScope,
  projectRoot: string,
  projectId: string,
  status: (id: string) => RuntimeStatus,
  approved: boolean,
) {
  if (approved !== true)
    throw new RangeError('Explicit private data provisioning approval required');
  if (!/^node-[a-f0-9]{32}$/.test(projectId)) throw new RangeError('Invalid Node project ID');
  checkedDirectory(projectRoot);
  const global = path.join(projectRoot, '.node-ports.lock');
  const fd = openSync(global, 'wx', 0o600);
  try {
    const folder = path.join(projectRoot, projectId);
    checkedDirectory(folder);
    const lock = path.join(folder, '.node-runtime.lock');
    const localFd = openSync(lock, 'wx', 0o600);
    try {
      const current = status(projectId);
      if (current.desired !== 'stopped' || !['not-provisioned', 'stopped'].includes(current.state))
        throw new Error('Node runtime must be offline before provisioning data');
      return scope.provision(projectId, true);
    } finally {
      closeSync(localFd);
      rmSync(lock);
    }
  } finally {
    closeSync(fd);
    rmSync(global);
  }
}

/** Hold the existing lifecycle lock; never stop or start a service as a backup side effect. */
export function createStoppedNodeDataSnapshot(
  snapshots: NodeProjectDataSnapshots,
  projectRoot: string,
  projectId: string,
  status: (id: string) => RuntimeStatus,
  approved: boolean,
) {
  if (approved !== true) throw new RangeError('Explicit Node data backup approval required');
  if (!/^node-[a-f0-9]{32}$/.test(projectId)) throw new RangeError('Invalid Node project ID');
  checkedDirectory(projectRoot);
  const lock = path.join(projectRoot, '.node-ports.lock');
  const fd = openSync(lock, 'wx', 0o600);
  try {
    const folder = path.join(projectRoot, projectId);
    checkedDirectory(folder);
    const runtimeLock = path.join(folder, '.node-runtime.lock');
    if (!absent(runtimeLock)) throw new Error('Node runtime operation pending');
    const marker = path.join(folder, RUNTIME_MARKER);
    const original = privateText(marker);
    const record = stored(original, projectId);
    if (record.desired !== 'stopped' || record.process !== null) {
      throw new Error('Node runtime stop not verified');
    }
    const offline = () => {
      if (!absent(runtimeLock) || privateText(marker) !== original) return false;
      const current = status(projectId);
      return (
        current.state === 'stopped' &&
        current.desired === 'stopped' &&
        current.port === record.port &&
        privateText(marker) === original &&
        absent(runtimeLock)
      );
    };
    return snapshots.createChecked(projectId, true, offline);
  } finally {
    closeSync(fd);
    rmSync(lock);
  }
}
