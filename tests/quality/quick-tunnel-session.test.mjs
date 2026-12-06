import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { startPublicationWorker } from '../../src/modules/host/quick-tunnel-worker.mjs';
import {
  QuickTunnelSession,
  QuickTunnelRegistry,
  DetachedQuickTunnelRegistry,
  quickTunnelUrl,
  probePublicHttps,
} from '../../src/modules/host/quick-tunnel-session.mjs';

const id = 'site-' + 'a'.repeat(32);
const other = 'site-' + 'b'.repeat(32);
const url = 'https://demo-one.trycloudflare.com';

function fixture({
  startupMs = 1000,
  stopMs = 100,
  acknowledgeStop = true,
  siteId = id,
  probeHttps = async () => true,
  readinessMs = 1000,
  readinessIntervalMs = 5,
} = {}) {
  const child = new EventEmitter();
  Object.assign(child, {
    pid: 42,
    exitCode: null,
    signalCode: null,
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
  const calls = [];
  child.kill = (signal) => {
    calls.push(signal);
    if (acknowledgeStop) {
      queueMicrotask(() => {
        child.signalCode = signal;
        child.emit('close');
      });
    }
    return true;
  };
  const origin = {
    address: () => ({ address: '127.0.0.1', port: 32123 }),
    close: () => calls.push('close-origin'),
    closeAllConnections: () => calls.push('close-connections'),
  };
  const manager = new QuickTunnelSession({
    resolveSite: (target) => (target === '/h2/' + siteId + '/' ? { port: 19080, path: '/' } : null),
    openOrigin: async () => origin,
    launch: (port) => {
      assert.equal(port, 32123);
      calls.push('launch');
      return child;
    },
    probeHttps,
    readinessMs,
    readinessIntervalMs,
    startupMs,
    stopMs,
  });
  return { manager, child, calls };
}

test('URL parsing accepts only dedicated HTTPS Quick Tunnel rows', () => {
  assert.equal(quickTunnelUrl('|  ' + url + '  |'), url);
  assert.equal(quickTunnelUrl(url), url);
  for (const invalid of [
    'https://api.trycloudflare.com',
    'http://demo-one.trycloudflare.com',
    url + '.example.org',
    url + '/admin',
    url + ':443',
    'https://-demo.trycloudflare.com',
    'https://demo-.trycloudflare.com',
    'https://a.b.trycloudflare.com',
    'unexpected log ' + url,
  ]) {
    assert.equal(quickTunnelUrl(invalid), null, invalid);
  }
});

test('explicit publication assigns a URL, excludes other sites and stops only its child', async () => {
  const { manager, child, calls } = fixture();
  assert.equal(manager.status().state, 'stopped');
  await assert.rejects(manager.start(other));
  assert.deepEqual(calls, []);
  assert.deepEqual(await manager.start(id), {
    siteId: id,
    state: 'starting',
    reason: 'waiting-public-url',
    url: null,
  });
  await assert.rejects(manager.start(id));
  await assert.rejects(manager.stop(other));
  child.stderr.write('Requesting https://api.trycloudflare.com\n');
  child.stderr.write('| https://demo-');
  assert.equal(manager.status().state, 'starting');
  child.stderr.write('one.trycloudflare.com |\n');
  await Promise.resolve();
  assert.deepEqual(manager.status(), {
    siteId: id,
    state: 'url-assigned',
    reason: 'public-https-verified',
    url,
  });
  child.stdout.write('https://another.trycloudflare.com\n');
  assert.equal(manager.status().url, url);
  assert.equal((await manager.stop(id)).state, 'stopped');
  assert.equal(manager.status().url, null);
  assert.deepEqual(calls, ['launch', 'close-origin', 'close-connections', 'SIGTERM']);
  child.stderr.write(url + '\n');
  assert.equal(manager.status().state, 'stopped');
});

test('connector exit withdraws the URL and closes the origin', async () => {
  const { manager, child, calls } = fixture();
  await manager.start(id);
  child.stdout.write(url + '\n');
  child.exitCode = 1;
  child.emit('close');
  assert.equal(manager.status().state, 'failed');
  assert.equal(manager.status().reason, 'connector-exited');
  assert.equal(manager.status().url, null);
  assert.deepEqual(calls, ['launch', 'close-origin', 'close-connections']);
});

test('startup timeout closes the origin and stops its child', async () => {
  const { manager, calls } = fixture({ startupMs: 5 });
  await manager.start(id);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(manager.status().state, 'failed');
  assert.equal(manager.status().reason, 'startup-timeout');
  assert.deepEqual(calls, ['launch', 'close-origin', 'close-connections', 'SIGTERM']);
});

test('unknown stop blocks another launch until the original child closes', async () => {
  const { manager, child, calls } = fixture({ stopMs: 5, acknowledgeStop: false });
  await manager.start(id);
  const stopped = manager.stop(id);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal((await stopped).state, 'unknown');
  await assert.rejects(manager.start(id));
  assert.equal(calls.filter((call) => call === 'SIGTERM').length, 1);
  child.emit('close');
  assert.equal(manager.status().state, 'stopped');
});

test('failed origin never starts a connector', async () => {
  const manager = new QuickTunnelSession({
    resolveSite: () => ({ port: 19080, path: '/' }),
    openOrigin: async () => {
      throw new Error('fixture failure');
    },
    launch: () => assert.fail('must not launch'),
  });
  assert.equal((await manager.start(id)).state, 'failed');
  assert.equal(manager.status().reason, 'launch-rejected');
});

test('eight independent publications isolate addresses and child stops', async () => {
  const ids = Array.from({ length: 9 }, (_, i) => 'site-' + i.toString(16).repeat(32));
  const fixtures = [];
  const registry = new QuickTunnelRegistry({
    createSession: () => {
      const current = fixture({ siteId: ids[fixtures.length] });
      fixtures.push(current);
      return current.manager;
    },
  });
  assert.equal(registry.status().state, 'stopped');
  await Promise.all(ids.slice(0, 8).map((siteId) => registry.start(siteId)));
  for (let i = 0; i < 8; i++) {
    fixtures[i].child.stdout.write('https://demo-' + i + '.trycloudflare.com\n');
  }
  await Promise.resolve();
  assert.equal(registry.statuses().length, 8);
  assert.equal(registry.status(ids[4]).url, 'https://demo-4.trycloudflare.com');
  await assert.rejects(registry.start(ids[8]), /limit reached/);
  await assert.rejects(registry.start(ids[0]), /already exists/);
  await assert.rejects(registry.stop(ids[8]));
  assert.equal((await registry.stop(ids[0])).state, 'stopped');
  assert.equal(registry.status().state, 'url-assigned');
  assert.equal(registry.status(ids[1]).url, 'https://demo-1.trycloudflare.com');
  assert.deepEqual(fixtures[1].calls, ['launch']);
  await registry.start(ids[8]);
  assert.equal(registry.statuses().length, 8);
  assert.equal(registry.status(ids[8]).state, 'starting');
  await Promise.all(ids.slice(1).map((siteId) => registry.stop(siteId)));
  assert.equal(registry.status().state, 'stopped');
});

test('uncertain stop retains its slot without blocking unrelated publications', async () => {
  const fixtures = [fixture({ stopMs: 5, acknowledgeStop: false }), fixture({ siteId: other })];
  let index = 0;
  const registry = new QuickTunnelRegistry({
    limit: 2,
    createSession: () => fixtures[index++].manager,
  });
  await registry.start(id);
  const stopped = registry.stop(id);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal((await stopped).state, 'unknown');
  await registry.start(other);
  assert.equal(registry.status(other).state, 'starting');
  assert.equal(registry.status(id).state, 'unknown');
  await assert.rejects(registry.start(id));
  await assert.rejects(registry.start('site-' + 'c'.repeat(32)), /limit reached/);
  await registry.stop(other);
  assert.equal(registry.status().state, 'unknown');
  fixtures[0].child.emit('close');
  assert.equal(registry.status().state, 'stopped');
});

test('DNS delay exposes the assigned URL immediately without disturbing the other publication', async () => {
  let attempts = 0;
  let complete;
  const delayed = fixture({
    siteId: other,
    probeHttps: async () => {
      attempts++;
      if (attempts === 1) throw Object.assign(new Error('DNS not ready'), { code: 'ENOTFOUND' });
      await new Promise((resolve) => {
        complete = resolve;
      });
      return true;
    },
  });
  const healthy = fixture();
  const registry = new QuickTunnelRegistry({
    createSession: (() => {
      const sessions = [healthy.manager, delayed.manager];
      return () => sessions.shift();
    })(),
  });
  await registry.start(id);
  await registry.start(other);
  healthy.child.stdout.write(url + '\n');
  delayed.child.stdout.write('https://demo-two.trycloudflare.com\n');
  await Promise.resolve();
  assert.equal(registry.status(id).reason, 'public-https-verified');
  assert.deepEqual(registry.status(other), {
    siteId: other,
    state: 'url-assigned',
    reason: 'public-https-checking',
    url: 'https://demo-two.trycloudflare.com',
  });
  for (let i = 0; i < 50 && !complete; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(typeof complete, 'function');
  complete();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(registry.status(other).reason, 'public-https-verified');
  assert.equal(registry.status(id).url, url);
  await registry.stop(other);
  assert.equal(registry.status(id).state, 'url-assigned');
  assert.deepEqual(healthy.calls, ['launch']);
  await registry.stop(id);
});

test('readiness deadline keeps an unconfirmed address without killing its connector', async () => {
  const { manager, child, calls } = fixture({
    probeHttps: async () => false,
    readinessMs: 20,
  });
  await manager.start(id);
  child.stdout.write(url + '\n');
  assert.equal(manager.status().url, url);
  assert.equal(manager.status().reason, 'public-https-checking');
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(manager.status(), {
    siteId: id,
    state: 'url-assigned',
    reason: 'public-https-unconfirmed',
    url,
  });
  assert.deepEqual(calls, ['launch']);
  await manager.stop(id);
});

test('stopping a site aborts its pending public readiness check', async () => {
  let signal;
  let complete;
  const { manager, child } = fixture({
    probeHttps: (_url, currentSignal) => {
      signal = currentSignal;
      return new Promise((resolve) => {
        complete = resolve;
      });
    },
  });
  await manager.start(id);
  child.stdout.write(url + '\n');
  await manager.stop(id);
  assert.equal(signal.aborted, true);
  complete(true);
  await Promise.resolve();
  assert.equal(manager.status().state, 'stopped');
  assert.equal(manager.status().url, null);
});

test('HTTPS readiness uses direct DNS only when system lookup fails, retaining TLS hostname', async () => {
  let fallbackCalls = 0;
  let received;
  const createResolver = () => ({
    resolve4(hostname, callback) {
      fallbackCalls++;
      assert.equal(hostname, 'demo-one.trycloudflare.com');
      callback(null, ['203.0.113.1']);
    },
    cancel() {},
  });
  const requestHttps = (target, options, response) => {
    assert.equal(target, url);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.agent, false);
    const req = new EventEmitter();
    req.end = () => {
      options.lookup('demo-one.trycloudflare.com', { all: true }, (error, addresses) => {
        if (error) req.emit('error', error);
        else {
          received = addresses;
          response({ statusCode: 200, resume() {} });
        }
      });
    };
    return req;
  };
  const signal = new AbortController().signal;
  const normal = await probePublicHttps(url, signal, {
    requestHttps,
    createResolver,
    systemLookup: (_host, _options, callback) =>
      callback(null, [{ address: '203.0.113.2', family: 4 }]),
  });
  assert.equal(normal, true);
  assert.equal(fallbackCalls, 0);
  assert.deepEqual(received, [{ address: '203.0.113.2', family: 4 }]);
  const fallback = await probePublicHttps(url, signal, {
    requestHttps,
    createResolver,
    systemLookup: (_host, _options, callback) =>
      callback(Object.assign(new Error('lookup'), { code: 'ENOTFOUND' })),
  });
  assert.equal(fallback, true);
  assert.equal(fallbackCalls, 1);
  assert.deepEqual(received, [{ address: '203.0.113.1', family: 4 }]);
});

test('DNS resolution alone never verifies HTTPS; non-200 or failed TLS remains unconfirmed', async () => {
  const signal = new AbortController().signal;
  const makeRequest = (statusCode, error) => (_url, _options, respond) => {
    const req = new EventEmitter();
    req.end = () => {
      if (error) req.emit('error', error);
      else respond({ statusCode, resume() {} });
    };
    return req;
  };
  assert.equal(await probePublicHttps(url, signal, { requestHttps: makeRequest(302) }), false);
  assert.equal(await probePublicHttps(url, signal, { requestHttps: makeRequest(503) }), false);
  await assert.rejects(
    probePublicHttps(url, signal, { requestHttps: makeRequest(null, new Error('TLS refused')) }),
    /TLS refused/,
  );
});

test('worker refuses startup without a private control identity', async () => {
  await assert.rejects(
    startPublicationWorker(new QuickTunnelRegistry(), null),
    /Missing publication control/,
  );
});

async function assertDetachedRegistrySurvives(t, kind) {
  const firstId = kind === 'node' ? 'node-' + 'a'.repeat(32) : id;
  const secondId = kind === 'node' ? 'node-' + 'b'.repeat(32) : other;
  const marker = randomUUID();
  const control = { socketPath: '\0pockethost-test-' + marker, secret: marker };
  const upstream = createServer((req, res) => res.end('fixture-origin'));
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => {
    upstream.closeAllConnections();
    upstream.close();
  });
  const controlModule = new URL('../../src/modules/host/quick-tunnel-control.mjs', import.meta.url)
    .href;
  const sessionModule = new URL('../../src/modules/host/quick-tunnel-session.mjs', import.meta.url)
    .href;
  const workerModule = new URL('../../src/modules/host/quick-tunnel-worker.mjs', import.meta.url)
    .href;
  // No cloudflared or public DNS: only synthetic child streams and local HTTP.
  const worker = [
    "import { EventEmitter } from 'node:events';",
    "import { PassThrough } from 'node:stream';",
    'import { QuickTunnelRegistry, QuickTunnelSession } from ' +
      JSON.stringify(sessionModule) +
      ';',
    'import { startPublicationWorker } from ' + JSON.stringify(workerModule) + ';',
    'const control = ' + JSON.stringify(control) + ';',
    'let sequence = 0;',
    'const kind = ' + JSON.stringify(kind) + ';',
    'const registry = new QuickTunnelRegistry({ kind, createSession: () => {',
    '  const index = ++sequence;',
    '  return new QuickTunnelSession({',
    '    kind,',
    '    resolveOwnedNode: (projectId) => ({ projectId, port: ' + upstream.address().port + ' }),',
    '    resolveSite: (route) => ({ port: ' +
      upstream.address().port +
      ', path: route.slice(41) || "/" }),',
    '    launch: (port) => {',
    '      const child = new EventEmitter();',
    '      Object.assign(child, { pid: 42, exitCode: null, signalCode: null, stdout: new PassThrough(), stderr: new PassThrough() });',
    '      child.kill = () => { queueMicrotask(() => child.emit("close")); return true; };',
    '      setImmediate(() => child.stdout.write("https://fixture-" + index + "-" + port + ".trycloudflare.com\\n"));',
    '      return child;',
    '    },',
    '    probeHttps: async () => true,',
    '  });',
    '} });',
    'const server = await startPublicationWorker(registry, control, kind);',
    'process.once("SIGTERM", async () => {',
    '  await Promise.allSettled(registry.statuses().filter(s => s.state !== "stopped" && s.state !== "failed").map(s => registry.stop(s.siteId)));',
    '  server.close(); process.exit(0);',
    '});',
    'setTimeout(() => process.exit(0), 30000).unref();',
  ].join('\n');
  const panel = [
    "import { spawn } from 'node:child_process';",
    'import { DetachedQuickTunnelRegistry } from ' + JSON.stringify(controlModule) + ';',
    'const control = ' + JSON.stringify(control) + ';',
    'const kind = ' + JSON.stringify(kind) + ';',
    'const client = new DetachedQuickTunnelRegistry({ kind, control: () => control, launch: () => {',
    '  const child = spawn(process.execPath, ["--input-type=module", "-e", ' +
      JSON.stringify(worker) +
      '], { detached: true, stdio: "ignore" });',
    '  console.log(child.pid); child.unref();',
    '} });',
    'await client.start(' + JSON.stringify(firstId) + ');',
    'await client.start(' + JSON.stringify(secondId) + ');',
  ].join('\n');
  let pid;
  try {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--input-type=module', '-e', panel],
      { timeout: 12000 },
    );
    pid = Number(stdout.trim());
  } catch (error) {
    pid = Number(error.stdout?.trim());
    throw error;
  } finally {
    t.after(() => {
      if (!Number.isSafeInteger(pid) || pid < 2) return;
      try {
        if (readFileSync('/proc/' + pid + '/cmdline', 'utf8').includes(marker))
          process.kill(pid, 'SIGTERM');
      } catch {
        // The isolated worker has already exited.
      }
    });
  }
  assert(Number.isSafeInteger(pid) && pid > 1);
  // execFile has returned: the original panel process no longer exists.
  const reconnected = new DetachedQuickTunnelRegistry({
    kind,
    control: () => control,
    launch: () => assert.fail('must not launch another worker'),
  });
  let before;
  for (let attempt = 0; attempt < 30; attempt++) {
    before = await reconnected.statuses();
    if (before.length === 2 && before.every((item) => item.state === 'url-assigned')) break;
    await delay(50);
  }
  assert.equal(before.length, 2);
  assert(before.every((item) => item.state === 'url-assigned'));
  assert.notEqual(before[0].url, before[1].url);
  const localUrl = (item) => 'http://127.0.0.1:' + /-(\d+)\.trycloudflare\.com$/.exec(item.url)[1];
  for (const item of before) {
    const response = await fetch(localUrl(item), { signal: AbortSignal.timeout(2000) });
    assert.equal(await response.text(), 'fixture-origin');
  }
  assert.equal((await reconnected.stop(firstId)).state, 'stopped');
  assert.deepEqual(
    await reconnected.status(secondId),
    before.find((item) => item.siteId === secondId),
  );
  const response = await fetch(localUrl(before[1]), { signal: AbortSignal.timeout(2000) });
  assert.equal(await response.text(), 'fixture-origin');
  assert.equal((await reconnected.stop(secondId)).state, 'stopped');
}

test('detached registry survives the launching panel process and keeps two origins independent', (t) =>
  assertDetachedRegistrySurvives(t, 'site'));

test('detached Node registry survives panel exit with independent real loopback origins', (t) =>
  assertDetachedRegistrySurvives(t, 'node'));
