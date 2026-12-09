import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  awaitNodeOperation,
  captureNodeScratch,
  deferNodeScratchRecovery,
  NodeScratchCompletionUnknown,
  recoverPendingNodeScratch,
  snapshotOwnedDescendants,
  watchNodeOperation,
} from '../../src/modules/host/node-operation-recovery.ts';

function fixture(t) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'ph-recovery-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = path.join(root, 'node-' + 'a'.repeat(32));
  const workspace = path.join(project, '.node-build-11111111-1111-4111-8111-111111111111');
  const lock = path.join(root, '.node-ports.lock');
  mkdirSync(project, { mode: 0o700 });
  mkdirSync(workspace, { mode: 0o700 });
  const fd = openSync(lock, 'wx', 0o600);
  const scratch = captureNodeScratch(root, workspace, fd);
  closeSync(fd);
  assert.ok(scratch);
  writeFileSync(path.join(workspace, 'private.txt'), 'owned');
  return { root, workspace, lock, scratch };
}

function observation() {
  const child = { pid: 12345, exitCode: null, signalCode: null };
  const present = (startTicks, group = child.pid, session = child.pid) => ({
    state: 'present',
    identity: { startTicks, parent: child.pid, group, session },
  });
  const processes = new Map([
    [child.pid, present('100')],
    [12346, present('101')],
  ]);
  let group = 'present';
  const probes = {
    read: (pid) => processes.get(pid) ?? { state: 'absent' },
    children: (pid) => (pid === child.pid ? '12346' : ''),
    group: () => group,
    pidAbsent: (pid) => !processes.has(pid),
  };
  const completion = watchNodeOperation(child, probes);
  return {
    child,
    probes,
    processes,
    present,
    completion,
    setGroup: (value) => {
      group = value;
    },
    finish: () => {
      child.exitCode = 1;
      processes.delete(child.pid);
      completion.noteClose();
    },
  };
}

test('late close and group absence recover only exact owned scratch and lock', (t) => {
  const { root, workspace, lock, scratch } = fixture(t);
  const observed = observation();
  observed.completion.beforeTerminate();
  assert.equal(observed.completion.eligible(), true);
  assert.equal(
    deferNodeScratchRecovery(
      scratch,
      new NodeScratchCompletionUnknown('fixture', observed.completion),
    ),
    false,
  );
  observed.setGroup('absent');
  observed.processes.delete(12346);
  assert.equal(recoverPendingNodeScratch(root), false); // No close yet.
  observed.finish();
  assert.equal(existsSync(workspace), false);
  assert.equal(existsSync(lock), false);
  assert.equal(recoverPendingNodeScratch(root), false);
});

test('present group or unknown descendant retains the marker until verified exit', (t) => {
  const { root, workspace, lock, scratch } = fixture(t);
  const observed = observation();
  observed.completion.beforeTerminate();
  deferNodeScratchRecovery(
    scratch,
    new NodeScratchCompletionUnknown('fixture', observed.completion),
  );
  observed.finish();
  assert.equal(existsSync(lock), true);
  observed.setGroup('unknown');
  assert.equal(recoverPendingNodeScratch(root), false);
  observed.setGroup('absent');
  observed.processes.set(12346, { state: 'unknown' });
  assert.equal(recoverPendingNodeScratch(root), false);
  observed.processes.delete(12346);
  assert.equal(recoverPendingNodeScratch(root), true);
  assert.equal(existsSync(workspace), false);
  assert.equal(existsSync(lock), false);
});

for (const scenario of ['leader-reuse', 'escaped-child', 'missing-leader']) {
  test('unattested ' + scenario + ' is never recovered automatically', (t) => {
    const { root, workspace, lock, scratch } = fixture(t);
    const observed = observation();
    if (scenario === 'leader-reuse') observed.processes.set(12345, observed.present('200'));
    if (scenario === 'escaped-child') observed.processes.set(12346, observed.present('101', 12346));
    if (scenario === 'missing-leader') observed.processes.delete(12345);
    observed.completion.beforeTerminate();
    assert.equal(observed.completion.eligible(), false);
    deferNodeScratchRecovery(
      scratch,
      new NodeScratchCompletionUnknown('fixture', observed.completion),
    );
    observed.setGroup('absent');
    observed.processes.delete(12346);
    observed.finish();
    assert.equal(recoverPendingNodeScratch(root), false);
    assert.equal(existsSync(lock), true);
    assert.equal(readFileSync(path.join(workspace, 'private.txt'), 'utf8'), 'owned');
  });
}

for (const target of ['workspace', 'lock']) {
  test('replacement of ' + target + ' invalidates retained ownership', (t) => {
    const { root, workspace, lock, scratch } = fixture(t);
    const observed = observation();
    observed.completion.beforeTerminate();
    deferNodeScratchRecovery(
      scratch,
      new NodeScratchCompletionUnknown('fixture', observed.completion),
    );
    const replaced = target === 'workspace' ? workspace : lock;
    renameSync(replaced, replaced + '.old');
    if (target === 'workspace') {
      mkdirSync(workspace, { mode: 0o700 });
      writeFileSync(path.join(workspace, 'foreign.txt'), 'preserve');
    } else writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
    observed.setGroup('absent');
    observed.processes.delete(12346);
    observed.finish();
    assert.equal(recoverPendingNodeScratch(root), false);
    assert.equal(existsSync(lock), true);
    assert.equal(existsSync(workspace), true);
    if (target === 'workspace')
      assert.equal(readFileSync(path.join(workspace, 'foreign.txt'), 'utf8'), 'preserve');
  });
}

test('native detached disposable child and descendant are attested before natural exit', async () => {
  const script = [
    "const { spawn } = require('node:child_process');",
    "const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2500)'], {stdio:'ignore'});",
    "console.log(child.pid);",
  ].join('\n');
  const child = spawn(process.execPath, ['-e', script], {
    detached: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const closed = once(child, 'close');
  let member;
  let eligible;
  let observed;
  const completion = watchNodeOperation(child);
  try {
    const [data] = await once(child.stdout, 'data');
    member = Number(String(data).trim());
    observed = snapshotOwnedDescendants(child.pid);
    completion.beforeTerminate();
    eligible = completion.eligible();
    assert.equal(completion.canRecover(), false);
  } finally {
    await closed;
  }
  completion.noteClose();
  assert.ok(Number.isSafeInteger(member) && member > 1);
  assert.ok(observed?.some((entry) => entry.pid === member));
  assert.equal(eligible, true);
  assert.equal(completion.canRecover(), true);
});

for (const scenario of ['owned-group', 'fallback', 'reused-pid']) {
  test('termination signals only the freshly attested leader: ' + scenario, async (t) => {
    const observed = observation();
    const child = Object.assign(new EventEmitter(), observed.child, {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: t.mock.fn(() => true),
    });
    const signal = t.mock.method(process, 'kill', () => {
      if (scenario === 'fallback') throw new Error('fixture group signal failure');
      return true;
    });
    try {
      const run = awaitNodeOperation(
        child,
        {
          timeoutMs: 90_000,
          outputLimit: 1,
          failureMessage: 'fixture failure',
          unavailableMessage: 'fixture unavailable',
        },
        observed.probes,
      );
      const rejected = assert.rejects(run, /termination unverified/);
      if (scenario === 'reused-pid') observed.processes.set(12345, observed.present('200'));
      child.stdout.emit('data', Buffer.alloc(2));
      child.stderr.emit('data', Buffer.alloc(2));
      child.exitCode = 1;
      child.emit('close', 1);
      await rejected;
      assert.deepEqual(
        signal.mock.calls.map((call) => call.arguments),
        scenario === 'reused-pid' ? [] : [[-12345, 'SIGKILL']],
      );
      assert.equal(child.kill.mock.callCount(), scenario === 'fallback' ? 1 : 0);
    } finally {
      signal.mock.restore();
    }
  });
}
