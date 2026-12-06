import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeProjectDataSnapshots } from '../../src/modules/host/node-project-data-snapshot.ts';
import {
  createStoppedNodeDataSnapshot,
  provisionOfflineNodeData,
} from '../../src/modules/host/node-data-backup-lifecycle.ts';
import { RUNTIME_MARKER } from '../../src/modules/host/node-runit-records.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-backup-lifecycle-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'projects');
  const source = path.join(home, 'data');
  const archive = path.join(home, 'snapshots');
  const project = new NodeProjectHost(root).create('Offline backup fixture');
  const folder = path.join(root, project.id);
  const marker = path.join(folder, RUNTIME_MARKER);
  const lock = path.join(root, '.node-ports.lock');
  const runtimeLock = path.join(folder, '.node-runtime.lock');
  const record = {
    schema: 1,
    owner: 'pockethost-node-runit',
    projectId: project.id,
    unit: nodeHostingUnitName(project.id),
    port: 19300,
    desired: 'stopped',
    activeRelease: 'r-' + 'a'.repeat(32),
    lastGoodRelease: 'r-' + 'a'.repeat(32),
    process: null,
    readinessNonce: 'b'.repeat(48),
    history: [],
  };
  writeFileSync(marker, JSON.stringify(record), { mode: 0o600 });
  const uploads = path.join(source, project.id, 'uploads');
  mkdirSync(uploads, { recursive: true, mode: 0o700 });
  const payload = path.join(uploads, 'sample.bin');
  writeFileSync(payload, 'synthetic data', { mode: 0o600 });
  const snapshots = new NodeProjectDataSnapshots(root, source, archive);
  const stopped = { state: 'stopped', desired: 'stopped', port: record.port };
  const create = (status = () => stopped, approved = true) =>
    createStoppedNodeDataSnapshot(snapshots, root, project.id, status, approved);
  return { create, snapshots, project, marker, record, lock, runtimeLock, stopped, payload };
}

test('checked capture holds the shared lifecycle lock through every stopped observation', (t) => {
  const { create, snapshots, project, lock, stopped, payload } = fixture(t);
  let observations = 0;
  const snapshot = create((id) => {
    assert.equal(id, project.id);
    assert.ok(existsSync(lock));
    observations++;
    return stopped;
  });
  assert.ok(observations >= 3);
  assert.equal(existsSync(lock), false);
  assert.equal(snapshots.verifySnapshot(project.id, snapshot.snapshot).integrity, 'verified');
  assert.equal(readFileSync(payload, 'utf8'), 'synthetic data');
});

test('backup refuses existing locks without removing another operation lock', (t) => {
  const { create, lock, runtimeLock, snapshots, project } = fixture(t);
  assert.throws(() => create(undefined, false), /approval/);
  writeFileSync(lock, 'other operation', { mode: 0o600 });
  assert.throws(() => create(), /EEXIST/);
  assert.equal(readFileSync(lock, 'utf8'), 'other operation');
  rmSync(lock);
  writeFileSync(runtimeLock, 'other runtime', { mode: 0o600 });
  assert.throws(() => create(), /pending/);
  assert.equal(readFileSync(runtimeLock, 'utf8'), 'other runtime');
  assert.equal(existsSync(lock), false);
  assert.deepEqual(snapshots.listSnapshots(project.id), []);
});

test('backup refuses unknown or running runtime and changed stop evidence before publish', (t) => {
  const { create, marker, record, lock, stopped, snapshots, project } = fixture(t);
  for (const state of ['running', 'unknown', 'not-provisioned']) {
    assert.throws(() => create(() => ({ ...stopped, state })), /offline/);
    assert.equal(existsSync(lock), false);
  }
  writeFileSync(marker, JSON.stringify({ ...record, process: { pid: 123, ticks: '456' } }));
  assert.throws(() => create(), /stop not verified/);
  writeFileSync(marker, JSON.stringify(record));
  let observations = 0;
  assert.throws(
    () =>
      create(() => {
        if (++observations === 2) writeFileSync(marker, JSON.stringify({ ...record, port: 19301 }));
        return stopped;
      }),
    /became active/,
  );
  assert.equal(existsSync(lock), false);
  assert.deepEqual(snapshots.listSnapshots(project.id), []);
});

test('data provisioning uses both lifecycle locks and refuses unknown or running state', (t) => {
  const { project, lock, runtimeLock, stopped } = fixture(t);
  const root = path.dirname(lock);
  let calls = 0;
  const scope = {
    provision(id, approved) {
      assert.equal(id, project.id);
      assert.equal(approved, true);
      assert.ok(existsSync(lock));
      assert.ok(existsSync(runtimeLock));
      calls++;
      return 'prepared';
    },
  };
  for (const state of ['running', 'unknown']) {
    assert.throws(
      () => provisionOfflineNodeData(scope, root, project.id, () => ({ ...stopped, state }), true),
      /offline/,
    );
  }
  writeFileSync(runtimeLock, 'other operation', { mode: 0o600 });
  assert.throws(
    () => provisionOfflineNodeData(scope, root, project.id, () => stopped, true),
    /EEXIST/,
  );
  assert.equal(readFileSync(runtimeLock, 'utf8'), 'other operation');
  rmSync(runtimeLock);
  assert.equal(
    provisionOfflineNodeData(scope, root, project.id, () => stopped, true),
    'prepared',
  );
  assert.equal(calls, 1);
  assert.equal(existsSync(lock), false);
  assert.equal(existsSync(runtimeLock), false);
});
