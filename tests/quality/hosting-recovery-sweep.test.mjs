import assert from 'node:assert/strict';
import test from 'node:test';
import { createHostingRecoverySweep } from '../../src/modules/host/hosting-recovery-sweep.ts';

test('existing tick gates recovery, isolates ambiguous projects and prevents overlap', async () => {
  const sweep = createHostingRecoverySweep();
  const calls = [];
  let release;
  let entered;
  const waiting = new Promise((resolve) => (entered = resolve));
  const pending = new Promise((resolve) => (release = resolve));
  sweep.register('unverified', {
    ids: () => {
      throw new Error('unverified inventory');
    },
    recover: async () => {
      throw new Error('must not launch');
    },
  });
  sweep.register('static', {
    ids: () => ['bad', 'first', 'second'],
    recover: async (id) => {
      calls.push(id);
      if (id === 'bad') throw new Error('unverified');
      if (id === 'first') {
        entered();
        await pending;
        return true;
      }
      return false;
    },
  });
  await sweep.tick(() => false);
  assert.deepEqual(calls, []);
  const active = sweep.tick(() => true);
  await waiting;
  await sweep.tick(() => true);
  assert.deepEqual(calls, ['bad', 'first']);
  release();
  await active;
  assert.deepEqual(calls, ['bad', 'first']);
});

test('loss of network or shutdown stops admission before the next project', async () => {
  const sweep = createHostingRecoverySweep();
  let ready = true;
  const calls = [];
  sweep.register('node', {
    ids: () => ['first', 'second'],
    recover: async (id) => {
      calls.push(id);
      ready = false;
      return false;
    },
  });
  await sweep.tick(() => ready);
  assert.deepEqual(calls, ['first']);
});

test('reconfiguration replaces a runtime inventory instead of duplicating it', async () => {
  const sweep = createHostingRecoverySweep();
  const calls = [];
  sweep.register('node', {
    ids: () => ['old'],
    recover: async (id) => {
      calls.push(id);
      return false;
    },
  });
  sweep.register('node', {
    ids: () => ['new'],
    recover: async (id) => {
      calls.push(id);
      return false;
    },
  });
  await sweep.tick(() => true);
  assert.deepEqual(calls, ['new']);
});
