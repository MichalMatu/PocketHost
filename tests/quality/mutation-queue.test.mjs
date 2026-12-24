import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMutationQueue,
  MUTATION_QUEUE_CAPACITY,
} from '../../src/modules/host/mutation-queue.ts';

test('mutation queue bounds active and waiting jobs, preserves FIFO and recovers after failure', async () => {
  const serialize = createMutationQueue();
  const calls = [];
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const first = serialize(async () => {
    calls.push(0);
    await gate;
    throw new Error('fixture failure');
  });
  const failed = assert.rejects(first, /fixture failure/);
  const waiting = Array.from({ length: MUTATION_QUEUE_CAPACITY - 1 }, (_, index) =>
    serialize(() => {
      calls.push(index + 1);
      return index + 1;
    }),
  );
  try {
    await assert.rejects(
      serialize(() => calls.push('overflow')),
      /capacity reached/,
    );
    assert.deepEqual(calls, [0]);
    assert.equal(await createMutationQueue()(() => 'independent'), 'independent');
  } finally {
    release();
    await failed;
    await Promise.all(waiting);
  }
  assert.deepEqual(
    calls,
    Array.from({ length: MUTATION_QUEUE_CAPACITY }, (_, index) => index),
  );
  assert.equal(await serialize(() => 'available'), 'available');
  await assert.rejects(
    serialize(() => {
      throw new Error('synchronous fixture failure');
    }),
    /synchronous fixture failure/,
  );
  assert.equal(await serialize(() => 'recovered'), 'recovered');
});
