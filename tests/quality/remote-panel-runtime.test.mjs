import assert from 'node:assert/strict';
import test from 'node:test';
import { createRemotePanelRuntime } from '../../src/modules/host/remote-panel-runtime.ts';

test('runtime is default-off and cannot publish or start before both local owners and a verified policy', async () => {
  let reads = 0;
  let starts = 0;
  let closes = 0;
  const auth = { fixture: true };
  const dispatch = async () => {};
  const deps = {
    enabled: false,
    readVerifiedPolicy: async () => {
      reads++;
      return null;
    },
    start: async () => {
      starts++;
      return {
        origin: 'http://127.0.0.1:12345',
        close: async () => {
          closes++;
        },
      };
    },
  };
  const off = createRemotePanelRuntime(deps);
  assert.equal(await off.bindPanelAuth(auth), null);
  assert.equal(await off.bindSites(dispatch), null);
  assert.equal(reads, 0);
  const denied = createRemotePanelRuntime({ ...deps, enabled: true });
  assert.equal(await denied.bindSites(dispatch), null);
  assert.equal(await denied.bindPanelAuth(auth), null);
  assert.equal(reads, 1);
  assert.equal(starts, 0);
  assert.throws(() => denied.bindPanelAuth({}));
  const policy = {
    origin: 'https://panel.example.test',
    issuer: 'https://test.cloudflareaccess.com',
    audience: 'a'.repeat(64),
    accounts: ['owner@example.test'],
    builtAdminDirectory: '/synthetic',
  };
  const ready = createRemotePanelRuntime({
    ...deps,
    enabled: true,
    readVerifiedPolicy: async () => policy,
    start: async (actualAuth, options) => {
      assert.equal(actualAuth, auth);
      assert.equal(options.handleScopedSites, dispatch);
      return deps.start();
    },
  });
  assert.equal(await ready.bindPanelAuth(auth), null);
  const first = ready.bindSites(dispatch);
  assert.equal(ready.bindSites(dispatch), first);
  assert.equal((await first).origin, 'http://127.0.0.1:12345');
  await ready.close();
  await ready.close();
  assert.equal(closes, 1);
  assert.equal(starts, 1);
  assert.equal(await ready.bindSites(dispatch), null);
});

test('verified policy refresh is lazy, coalesced, fail-closed and bound to the original owner/route', async () => {
  let now = 0;
  let reads = 0;
  const policy = {
    origin: 'https://panel.example.test',
    issuer: 'https://test.cloudflareaccess.com',
    audience: 'a'.repeat(64),
    accounts: ['owner@example.test'],
    builtAdminDirectory: '/synthetic',
  };
  let reply = async () => policy;
  let current;
  const runtime = createRemotePanelRuntime({
    enabled: true,
    monotonicClock: () => now,
    readVerifiedPolicy: async () => {
      reads++;
      return reply();
    },
    start: async (actualAuth, options) => {
      assert.ok(actualAuth);
      current = options.policyCurrent;
      return { origin: 'http://127.0.0.1:12345', close: async () => {} };
    },
  });
  await runtime.bindPanelAuth({});
  await runtime.bindSites(async () => {});
  assert.equal(reads, 1);
  assert.equal(await current(), true);
  now = 299999;
  assert.equal(await current(), true);
  assert.equal(reads, 1);
  now = 300000;
  let complete;
  reply = () =>
    new Promise((resolve) => {
      complete = resolve;
    });
  const a = current(),
    b = current();
  assert.equal(reads, 2);
  complete(null);
  assert.deepEqual(await Promise.all([a, b]), [false, false]);
  assert.equal(await current(), false);
  assert.equal(reads, 2);
  now += 30000;
  reply = async () => ({ ...policy, accounts: ['other@example.test'] });
  assert.equal(await current(), false);
  assert.equal(reads, 3);
  now += 30000;
  reply = async () => {
    throw Error('transient fixture');
  };
  assert.equal(await current(), false);
  assert.equal(reads, 4);
  now += 30000;
  reply = async () => policy;
  assert.equal(await current(), true);
  assert.equal(reads, 5);
  await runtime.close();
  assert.equal(await current(), false);
});

test('startup retries transient policy errors only within a bounded scope and cancels on close', async () => {
  const auth = {},
    dispatch = async () => {};
  const policy = {
    origin: 'https://panel.example.test',
    issuer: 'https://test.cloudflareaccess.com',
    audience: 'a'.repeat(64),
    accounts: ['owner@example.test'],
    builtAdminDirectory: '/synthetic',
  };
  let reads = 0,
    starts = 0,
    cancels = 0,
    callback;
  const deps = {
    enabled: true,
    readVerifiedPolicy: async () => {
      reads++;
      if (reads < 2) throw Error('transient fixture');
      return policy;
    },
    start: async () => {
      starts++;
      return { origin: 'http://127.0.0.1:12345', close: async () => {} };
    },
    scheduleRetry: (fn, delay) => {
      assert.equal(delay, 15000);
      callback = fn;
      return () => {
        cancels++;
      };
    },
  };
  const runtime = createRemotePanelRuntime(deps);
  await runtime.bindPanelAuth(auth);
  await assert.rejects(runtime.bindSites(dispatch), /transient fixture/);
  assert.equal(reads, 1);
  assert.equal(starts, 0);
  callback();
  assert.equal((await runtime.bindSites(dispatch)).origin, 'http://127.0.0.1:12345');
  assert.equal(reads, 2);
  assert.equal(starts, 1);
  await runtime.close();
  const stopped = createRemotePanelRuntime({
    ...deps,
    readVerifiedPolicy: async () => {
      throw Error('transient fixture');
    },
  });
  await stopped.bindPanelAuth(auth);
  await assert.rejects(stopped.bindSites(dispatch));
  await stopped.close();
  assert.equal(cancels, 1);
  callback();
  assert.equal(starts, 1);
  let total = 0;
  const queued = [];
  const exhausted = createRemotePanelRuntime({
    ...deps,
    readVerifiedPolicy: async () => {
      total++;
      throw Error('fixture outage');
    },
    scheduleRetry: (fn) => {
      queued.push(fn);
      return () => {};
    },
  });
  await exhausted.bindPanelAuth(auth);
  await assert.rejects(exhausted.bindSites(dispatch));
  for (let n = 0; n < 2; n++) {
    assert.equal(queued.length, 1);
    queued.shift()();
    await assert.rejects(exhausted.bindSites(dispatch));
  }
  assert.equal(queued.length, 0);
  assert.equal(total, 3);
  await exhausted.close();
  const denied = createRemotePanelRuntime({
    ...deps,
    readVerifiedPolicy: async () => null,
    scheduleRetry: () => assert.fail('definite denial never retries'),
  });
  await denied.bindPanelAuth(auth);
  assert.equal(await denied.bindSites(dispatch), null);
  await denied.close();
});
