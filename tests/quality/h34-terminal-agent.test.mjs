import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmdirSync, mkdirSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { terminalLaunchPlan, TermuxTerminal } from '../../src/modules/host/termux-terminal.ts';
import {
  admitsAgentCommand,
  OWNER_AGENT_CAPABILITIES,
  ownerAgentCapabilities,
} from '../../src/modules/host/termux-agent-contract.ts';

test('H3.4 ttyd launch plan binds one writable terminal exclusively to a private socket', () => {
  const plan = terminalLaunchPlan();
  assert.equal(plan.executable, '/data/data/com.termux/files/usr/bin/ttyd');
  assert.deepEqual(plan.args.slice(0, 8), [
    '--interface',
    plan.socketPath,
    '--writable',
    '--once',
    '--max-clients',
    '1',
    '--base-path',
    '/terminal',
  ]);
  assert.match(plan.socketPath, /\/tmp\/ph-tty-\d+\/t\.sock$/);
  assert.equal(plan.args.includes('--port'), false);
  assert.equal(plan.url, '/terminal/');
  assert.equal(plan.args.includes('--credential'), false);
  assert.equal(Object.hasOwn(plan.env, 'GITHUB_TOKEN'), false);
  assert.equal(plan.env.PATH, '/data/data/com.termux/files/usr/bin');
  assert.deepEqual(new TermuxTerminal().status(), { running: false, url: null });
});
test('H3.4 Local Agent non-browser calls require exact typed intent but no password', () => {
  const allowed = {
    intent: 'termux-admin',
    agentIntent: 'termux-owner-agent',
  };
  assert.equal(admitsAgentCommand(allowed), true);
  assert.equal(admitsAgentCommand({ ...allowed, fetchSite: 'cross-site' }), false);
  assert.equal(admitsAgentCommand({ ...allowed, origin: 'http://evil.example' }), false);
  assert.equal(admitsAgentCommand({ ...allowed, agentIntent: 'unknown' }), false);
  assert.equal(admitsAgentCommand({ ...allowed, intent: 'other' }), false);
  assert.equal(OWNER_AGENT_CAPABILITIES.loginRequired, false);
  assert.ok(OWNER_AGENT_CAPABILITIES.actions.includes('restic-system'));
  assert.ok(!OWNER_AGENT_CAPABILITIES.actions.includes('arbitrary-shell'));
});

async function terminalFixture(t, delayedStop) {
  const parent = mkdtempSync(join(tmpdir(), 'ph-t-'));
  const directory = join(parent, 'owned');
  const socketPath = join(directory, 't.sock');
  // Disposable UNIX socket child only; never start the real ttyd or SSH.
  const source = `
    const server = require('node:net').createServer(socket => socket.end());
    let signals = 0;
    process.on('SIGTERM', () => {
      signals++;
      setTimeout(() => server.close(() => process.exit(0)), signals === 1 ? ${delayedStop} : 0);
    });
    server.listen(${JSON.stringify(socketPath)});
    setTimeout(() => process.exit(0), 12000).unref();
  `;
  const terminal = new TermuxTerminal({
    ...terminalLaunchPlan(),
    executable: process.execPath,
    args: ['-e', source],
    socketPath,
  });
  t.after(async () => {
    await terminal.stop();
    rmdirSync(parent);
  });
  return terminal;
}

test('A3 terminal stop waits for owned child exit and supports immediate reopen', async (t) => {
  const terminal = await terminalFixture(t, 500);
  assert.deepEqual(await terminal.start(), { running: true, url: '/terminal/' });
  const pending = terminal.stop();
  assert.equal(terminal.status().running, true);
  await assert.rejects(terminal.start(), /stopping/);
  assert.deepEqual(await pending, { running: false, url: null });
  assert.equal(terminal.status().running, false);
  assert.deepEqual(await terminal.start(), { running: true, url: '/terminal/' });
  assert.deepEqual(await terminal.stop(), { running: false, url: null });
});

test('A3 terminal stop timeout retains the owned process and permits a deliberate second stop', async (t) => {
  const terminal = await terminalFixture(t, 8000);
  assert.equal((await terminal.start()).running, true);
  await assert.rejects(terminal.stop(), /stop unconfirmed/);
  assert.equal(terminal.status().running, true);
  assert.deepEqual(await terminal.stop(), { running: false, url: null });
  assert.equal(terminal.status().running, false);
});

test('terminal startup does not expose a URL or complete another Start before readiness', async (t) => {
  const terminal = new TermuxTerminal();
  let complete;
  let calls = 0;
  // Simulate the precise interval after spawn and before the loopback probe succeeds.
  t.mock.method(terminal, 'startOnce', async () => {
    calls++;
    terminal.child = { exitCode: null, signalCode: null };
    await new Promise((resolve) => {
      complete = resolve;
    });
    terminal.ready = true;
    return terminal.status();
  });
  const first = terminal.start();
  assert.deepEqual(terminal.status(), { running: false, url: null });
  const second = terminal.start();
  let completed = false;
  void second.then(() => {
    completed = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(completed, false);
  assert.equal(calls, 1);
  await assert.rejects(terminal.stop(), /starting/);
  complete();
  assert.deepEqual(await first, { running: true, url: '/terminal/' });
  assert.deepEqual(await second, { running: true, url: '/terminal/' });
  assert.deepEqual(terminal.status(), { running: true, url: '/terminal/' });
  terminal.child = null;
});

test('D48 a live owned child remains stoppable when listener readiness is lost', async (t) => {
  const terminal = await terminalFixture(t, 0);
  assert.deepEqual(await terminal.start(), { running: true, url: '/terminal/' });
  const probe = t.mock.method(terminal, 'probeSocket', async () => false);
  assert.deepEqual(await terminal.observeStatus(), { running: true, url: null });
  assert.deepEqual(await terminal.start(), { running: true, url: null });
  probe.mock.mockImplementation(async () => {
    throw new Error('Unverified loopback');
  });
  assert.deepEqual(await terminal.observeStatus(), { running: true, url: null });
  probe.mock.restore();
  assert.deepEqual(await terminal.observeStatus(), { running: true, url: '/terminal/' });
  assert.deepEqual(await terminal.stop(), { running: false, url: null });
  assert.deepEqual(await terminal.observeStatus(), { running: false, url: null });
});

test('D48 failed startup cleanup keeps Stop available without advertising a URL', async (t) => {
  const terminal = new TermuxTerminal();
  terminal.child = { exitCode: null, signalCode: null };
  const probe = t.mock.method(terminal, 'probeSocket', async () => true);
  assert.deepEqual(await terminal.observeStatus(), { running: true, url: null });
  assert.equal(probe.mock.callCount(), 0);
  terminal.child = null;
});

test('private terminal refuses an existing directory rather than adopting it', async (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'ph-t-'));
  const directory = join(parent, 'foreign');
  mkdirSync(directory, { mode: 0o700 });
  const terminal = new TermuxTerminal({
    ...terminalLaunchPlan(),
    socketPath: join(directory, 't.sock'),
  });
  t.after(() => {
    rmdirSync(directory);
    rmdirSync(parent);
  });
  const before = lstatSync(directory);
  await assert.rejects(terminal.start(), /EEXIST/);
  assert.equal(lstatSync(directory).ino, before.ino);
  assert.equal(terminal.status().running, false);
});

test('agent capabilities advertise direct HTTP only before panel activation', () => {
  assert.equal(ownerAgentCapabilities(false), OWNER_AGENT_CAPABILITIES);
  const configured = ownerAgentCapabilities(true);
  assert.equal(configured.loginRequired, true);
  assert.deepEqual(configured.actions, []);
  assert.deepEqual(configured.headers, {});
  assert.match(configured.notes.join(' '), /GitHub task transport/);
  assert.equal(OWNER_AGENT_CAPABILITIES.loginRequired, false);
});
