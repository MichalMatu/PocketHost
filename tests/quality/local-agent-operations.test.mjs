import assert from 'node:assert/strict';
import test from 'node:test';
import fs, { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { LocalAgentOperationsHost } from '../../src/modules/host/local-agent-operations.ts';
import { selectedAgentRoot, managedAgentRoot } from '../../src/modules/host/managed-agent.ts';

function fixture(installationId = 'fa8acc66-2f97-4600-845f-b35b0ada3a78') {
  const home = mkdtempSync(path.join(os.tmpdir(), 'pockethost-agent-operations-'));
  const config = path.join(home, '.config/local-agent');
  const root = path.join(home, '.local/state/local-agent/termux');
  mkdirSync(config, { recursive: true });
  writeFileSync(
    path.join(config, 'termux.json'),
    JSON.stringify({
      host_id: 'android-termux-a8',
      installation_id: installationId,
    }),
  );
  for (const name of ['termux-agent', 'a8-operator-sshd']) {
    const folder = path.join(root, 'runit/services', name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'run'), '#!/bin/sh\n');
  }
  return { home, root };
}

test('Agent operations refuse a foreign installation without invoking runit', async () => {
  const f = fixture('unknown-installation');
  const commands = [];
  try {
    const host = new LocalAgentOperationsHost(f.home, (...args) => {
      commands.push(args);
      return { status: 0, stdout: '' };
    });
    await assert.rejects(host.apply('agent-start'), /wrong-agent-installation/);
    assert.deepEqual(commands, []);
    assert.equal(existsSync(path.join(f.root, 'INTAKE_PAUSED')), false);
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test('Agent operations reject unverified runit observations without lifecycle calls', async () => {
  const f = fixture();
  const commands = [];
  try {
    const host = new LocalAgentOperationsHost(f.home, (args, timeout) => {
      commands.push([args, timeout]);
      return { status: 1, stdout: 'unknown service' };
    });
    await assert.rejects(host.apply('agent-stop'), /agent-state-not-confirmed/);
    assert.ok(commands.length >= 1);
    assert.ok(commands.every(([args]) => args[0] === 'status'));
    assert.equal(existsSync(path.join(f.root, 'INTAKE_PAUSED')), false);
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test('Agent pause refuses a runtime without attested pause support', async () => {
  const f = fixture();
  const commands = [];
  try {
    const folder = path.join(f.root, 'runit/services/termux-agent');
    writeFileSync(path.join(folder, 'run'), '#!/bin/sh\n' + 'a'.repeat(40) + '\n');
    const host = new LocalAgentOperationsHost(f.home, (args) => {
      commands.push(args);
      return { status: 0, stdout: 'run: ' + args[1] + ': (pid 123) 10s' };
    });
    await assert.rejects(host.apply('agent-pause'), /pause-requires-updated-agent/);
    assert.ok(commands.length >= 1);
    assert.ok(commands.every((args) => args[0] === 'status'));
    assert.equal(existsSync(path.join(f.root, 'INTAKE_PAUSED')), false);
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test('Agent stop refuses unknown inventory and unfinished tasks before lifecycle calls', async () => {
  const f = fixture();
  const commands = [];
  try {
    const host = new LocalAgentOperationsHost(f.home, (args) => {
      commands.push(args);
      return { status: 0, stdout: 'run: ' + args[1] + ': (pid 123) 10s' };
    });
    await assert.rejects(host.apply('agent-stop'), /agent-task-inventory-unverified/);
    const claims = path.join(f.root, 'claims');
    const results = path.join(f.root, 'results');
    mkdirSync(claims);
    await assert.rejects(host.apply('agent-stop'), /agent-task-inventory-unverified/);
    mkdirSync(results);
    writeFileSync(path.join(claims, 'fixture-task.json'), '{}');
    await assert.rejects(host.apply('agent-stop'), /agent-active-task-not-finished/);
    assert.ok(commands.length >= 3);
    assert.ok(commands.every((args) => args[0] === 'status'));
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test('task projections retain stable limits and avoid completed claim stats only for reads', (t) => {
  const f = fixture();
  const claims = path.join(f.root, 'claims');
  const results = path.join(f.root, 'results');
  mkdirSync(claims);
  mkdirSync(results);
  t.after(() => rmSync(f.home, { recursive: true, force: true }));
  const time = new Date('2026-01-01T00:00:00Z');
  const completed = [];
  for (let i = 0; i < 40; i++) {
    const id = 'finished-' + String(i).padStart(2, '0');
    completed.push(id);
    for (const folder of [claims, results]) {
      const file = path.join(folder, id + '.json');
      const digest = 'a'.repeat(64);
      const claim = { version: 1, id, status: 'execution_may_have_started', task_digest: digest };
      const spool = {
        version: 1,
        id,
        status: 'done',
        task_digest: digest,
        target_host_id: 'fixture-host',
        target_installation_id: 'fixture-installation',
        result: { id, status: 'done' },
      };
      writeFileSync(file, JSON.stringify(folder === claims ? claim : spool));
      fs.utimesSync(file, time, time);
    }
  }
  for (let i = 0; i < 20; i++) {
    const file = path.join(claims, 'active-' + String(i).padStart(2, '0') + '.json');
    writeFileSync(file, '{}');
    fs.utimesSync(file, time, time);
  }
  const names = (folder) => fs.readdirSync(folder, { withFileTypes: true }).map((x) => x.name);
  const expectedCurrent = names(claims)
    .filter((name) => name.startsWith('active-'))
    .slice(0, 12)
    .map((name) => name.slice(0, -5));
  const expectedRecent = names(results)
    .slice(0, 24)
    .map((name) => name.slice(0, -5));
  const original = fs.lstatSync;
  const observed = [];
  const mock = t.mock.method(fs, 'lstatSync', (file, ...args) => {
    if (typeof file === 'string' && file.endsWith('.json')) observed.push(file);
    return original(file, ...args);
  });
  syncBuiltinESMExports();
  try {
    const host = new LocalAgentOperationsHost(f.home);
    const snapshot = host.tasks();
    assert.equal(snapshot.claims, 60);
    assert.equal(snapshot.results, 40);
    assert.deepEqual(
      snapshot.current.map((task) => task.id),
      expectedCurrent,
    );
    assert.deepEqual(
      snapshot.recent.map((task) => task.id),
      expectedRecent,
    );
    assert.equal(observed.length, 60);
    observed.length = 0;
    assert.deepEqual(host.tasks(true), snapshot);
    assert.equal(observed.length, 100);
    assert.ok(completed.every((id) => observed.includes(path.join(claims, id + '.json'))));
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
});

test('read-only agent status awaits async probes and preserves strict synchronous parsing', async (t) => {
  const f = fixture();
  t.after(() => rmSync(f.home, { recursive: true, force: true }));
  let complete;
  let syncCalls = 0;
  const calls = [];
  const host = new LocalAgentOperationsHost(
    f.home,
    (args) => {
      syncCalls++;
      return { status: 0, stdout: 'run: ' + args[1] + ': (pid 123) 10s' };
    },
    (args, timeout) => {
      calls.push([args, timeout]);
      return new Promise((resolve) => {
        complete = resolve;
      });
    },
  );
  const pending = host.statusAsync('termux-agent');
  assert.equal(syncCalls, 0);
  const folder = path.join(f.root, 'runit/services/termux-agent');
  assert.deepEqual(calls, [[['status', folder], 2200]]);
  complete({ status: 0, stdout: 'run: ' + folder + ': (pid 123) 10s' });
  assert.deepEqual(await pending, host.status('termux-agent'));
  assert.equal(syncCalls, 1);
  const invalid = host.statusAsync('termux-agent');
  complete({ status: 0, stdout: 'run: /foreign: (pid 123) 10s' });
  assert.equal((await invalid).state, 'unavailable');
  const failed = host.statusAsync('termux-agent');
  complete({ status: null, stdout: '', error: new Error('timeout') });
  assert.equal((await failed).state, 'unavailable');
});

test('Agent ledger remains consistent above 2048 entries', async (t) => {
  const f = fixture();
  t.after(() => rmSync(f.home, { recursive: true, force: true }));
  const claims = path.join(f.root, 'claims');
  const results = path.join(f.root, 'results');
  mkdirSync(claims);
  mkdirSync(results);
  const old = new Date('2026-01-01T00:00:00Z');
  for (let i = 0; i < 2306; i++) {
    const id = 'task-' + String(i);
    const digest = 'b'.repeat(64);
    const claim = path.join(claims, id + '.json');
    const result = path.join(results, id + '.json');
    writeFileSync(
      claim,
      JSON.stringify({
        version: 1,
        id,
        status: 'execution_may_have_started',
        task_digest: digest,
      }),
    );
    writeFileSync(
      result,
      JSON.stringify({
        version: 1,
        id,
        status: 'done',
        task_digest: digest,
        target_host_id: 'fixture-host',
        target_installation_id: 'fixture-installation',
        result: { id, status: 'done' },
      }),
    );
    fs.utimesSync(claim, old, old);
    fs.utimesSync(result, old, old);
  }
  writeFileSync(path.join(claims, 'unresolved.json'), '{}');
  const { readAgentLedger } = await import('../../src/modules/host/local-agent-ledger.ts');
  const ledger = readAgentLedger(f.home, f.root);
  const operations = new LocalAgentOperationsHost(f.home).tasks();
  assert.equal(ledger.claims, 2307);
  assert.equal(ledger.results, 2306);
  assert.equal(ledger.unresolved, 1);
  assert.equal(ledger.orphan, 0);
  assert.equal(ledger.latest?.status, 'done');
  assert.equal(operations.claims, ledger.claims);
  assert.equal(operations.results, ledger.results);
  assert.equal(operations.current[0]?.id, 'unresolved');
  assert.equal(operations.recent.length, 24);
});

test('retired result receipts resolve claims without counting as full local spools', async (t) => {
  const f = fixture();
  t.after(() => rmSync(f.home, { recursive: true, force: true }));
  for (const name of ['claims', 'results', 'retired-results']) mkdirSync(path.join(f.root, name));
  const digest = 'a'.repeat(64);
  const id = 'retired';
  writeFileSync(
    path.join(f.root, 'claims', id + '.json'),
    JSON.stringify({
      version: 1,
      id,
      status: 'execution_may_have_started',
      task_digest: digest,
    }),
  );
  const file = path.join(f.root, 'retired-results', id + '.json');
  writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      id,
      status: 'done',
      task_digest: digest,
      target_host_id: 'fixture-host',
      target_installation_id: 'fixture-installation',
      result_oid: 'b'.repeat(40),
    }),
  );
  const { readAgentLedger } = await import('../../src/modules/host/local-agent-ledger.ts');
  const ledger = readAgentLedger(f.home, f.root);
  assert.equal(ledger.claims, 1);
  assert.equal(ledger.results, 0);
  assert.equal(ledger.unresolved, 0);
  assert.deepEqual(ledger.current, []);
  assert.equal(readAgentLedger(f.home, f.root, undefined, true).unresolved, 0);
  writeFileSync(file, '{}');
  assert.equal(readAgentLedger(f.home, f.root, undefined, true).claims, null);
});

test('prepared and partially paired managed state cannot redirect legacy monitoring or Control', (t) => {
  const f = fixture();
  t.after(() => rmSync(f.home, { recursive: true, force: true }));
  const managed = managedAgentRoot(f.home);
  mkdirSync(managed, { recursive: true });
  assert.equal(selectedAgentRoot(f.home), f.root);
  writeFileSync(path.join(managed, 'config.json'), '{}');
  assert.equal(selectedAgentRoot(f.home), f.root);
  const host = new LocalAgentOperationsHost(f.home);
  assert.equal(host.root, f.root);
  writeFileSync(path.join(managed, 'paired.json'), '{}');
  assert.equal(selectedAgentRoot(f.home), managed);
  assert.equal(host.root, managed);
});
