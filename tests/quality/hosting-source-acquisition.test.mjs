import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMutationQueue,
  createSourceAcquisitionQueue,
} from '../../src/modules/host/mutation-queue.ts';

test('source acquisition commits only with fresh proof, and a failed acquisition releases its FIFO', async () => {
  const serial = createMutationQueue();
  const acquire = createSourceAcquisitionQueue(serial);
  let revision = 'old';
  let enters = 0;
  let writes = 0;
  let entered, release;
  const started = new Promise((resolve) => (entered = resolve));
  const wait = new Promise((resolve) => (release = resolve));
  const pending = assert.rejects(
    acquire(
      'first',
      () => revision,
      async (commit) => {
        enters++;
        entered();
        await wait;
        return commit(() => ++writes);
      },
    ),
    /target changed/,
  );
  await started;
  const later = acquire(
    'second',
    () => revision,
    async (commit) => {
      enters++;
      return commit(() => ++writes);
    },
  );
  let timer;
  try {
    await Promise.race([
      serial(() => {
        revision = 'retired';
      }),
      new Promise(
        (_, reject) => (timer = setTimeout(() => reject(Error('mutation blocked')), 2500)),
      ),
    ]);
    assert.equal(enters, 1);
  } finally {
    clearTimeout(timer);
    release();
  }
  await pending;
  assert.equal(await later, 1);
  assert.equal(writes, 1);
  await assert.rejects(
    acquire(
      'interrupted',
      () => revision,
      async () => {
        throw Error('interrupted');
      },
    ),
    /interrupted/,
  );
  assert.equal(
    await acquire(
      'retry',
      () => revision,
      async (commit) => commit(() => ++writes),
    ),
    2,
  );
});

test('overlapping same target never fetches again even when the first commit is unchanged', async () => {
  const serial = createMutationQueue();
  const acquire = createSourceAcquisitionQueue(serial);
  let entered, release;
  const started = new Promise((resolve) => (entered = resolve));
  const wait = new Promise((resolve) => (release = resolve));
  let reads = 0;
  const run = () =>
    acquire(
      'same',
      () => 'unchanged',
      async (commit) => {
        reads++;
        entered();
        await wait;
        return commit(() => 'unchanged');
      },
    );
  const first = run();
  await started;
  try {
    await assert.rejects(run(), /acquisition already pending/);
    assert.equal(reads, 1);
  } finally {
    release();
  }
  assert.equal(await first, 'unchanged');
  assert.equal(await run(), 'unchanged');
  assert.equal(reads, 2);
});
