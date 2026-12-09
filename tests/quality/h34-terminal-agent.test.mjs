import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:net';
import { terminalLaunchPlan, TermuxTerminal } from '../../src/modules/host/termux-terminal.ts';
import {
  admitsAgentCommand,
  OWNER_AGENT_CAPABILITIES,
} from '../../src/modules/host/termux-agent-contract.ts';

test('H3.4 ttyd launch plan binds one writable terminal exclusively to loopback', () => {
  const plan = terminalLaunchPlan();
  assert.equal(plan.executable, '/data/data/com.termux/files/usr/bin/ttyd');
  assert.deepEqual(plan.args.slice(0, 9), [
    '--interface',
    '127.0.0.1',
    '--port',
    '18798',
    '--writable',
    '--once',
    '--max-clients',
    '1',
    '--base-path',
  ]);
  assert.equal(plan.args[9], '/terminal');
  assert.equal(plan.port, 18798);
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

async function fixturePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function terminalFixture(t, delayedStop) {
  const port = await fixturePort();
  // Disposable loopback child only; never start the real ttyd or SSH.
  const source = `
    const server = require('node:net').createServer(socket => socket.end());
    let signals = 0;
    process.on('SIGTERM', () => {
      signals++;
      setTimeout(() => server.close(() => process.exit(0)), signals === 1 ? ${delayedStop} : 0);
    });
    server.listen(${port}, '127.0.0.1');
    setTimeout(() => process.exit(0), 12000).unref();
  `;
  const terminal = new TermuxTerminal({
    ...terminalLaunchPlan(),
    executable: process.execPath,
    args: ['-e', source],
    port,
  });
  t.after(async () => {
    if (terminal.status().running) await terminal.stop();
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
  const probe = t.mock.method(terminal, 'probePort', async () => false);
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
  const probe = t.mock.method(terminal, 'probePort', async () => true);
  assert.deepEqual(await terminal.observeStatus(), { running: true, url: null });
  assert.equal(probe.mock.callCount(), 0);
  terminal.child = null;
});
