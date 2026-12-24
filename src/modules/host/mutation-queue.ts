/** Bound each existing FIFO independently; no new worker or cancellation policy. */
export const MUTATION_QUEUE_CAPACITY = 32;

export function createMutationQueue() {
  let tail: Promise<void> = Promise.resolve();
  let pending = 0;
  return async function serialize<T>(job: () => T | Promise<T>): Promise<T> {
    if (pending >= MUTATION_QUEUE_CAPACITY) throw new Error('Mutation queue capacity reached');
    pending++;
    const action = tail.then(job).finally(() => {
      pending--;
    });
    tail = action.then(
      () => undefined,
      () => undefined,
    );
    return action;
  };
}

export type MutationSerializer = ReturnType<typeof createMutationQueue>;

/** Preserve one active source acquisition per existing runtime queue. Long reads
 * cannot block unrelated mutations; only verified preflight and final commit
 * use the original mutation FIFO. Both queues retain their existing bound. */
export function createSourceAcquisitionQueue(serialize: MutationSerializer) {
  const acquire = createMutationQueue();
  const pending = new Set<string>();
  return async function stage<T>(
    target: string,
    proof: () => string,
    read: (commit: MutationSerializer) => Promise<T>,
  ): Promise<T> {
    if (pending.has(target)) throw new Error('Source acquisition already pending for target');
    pending.add(target);
    try {
      return await acquire(async () => {
        const before = await serialize(proof);
        return read((write) =>
          serialize(() => {
            if (proof() !== before) throw new Error('Source target changed during acquisition');
            return write();
          }),
        );
      });
    } finally {
      pending.delete(target);
    }
  };
}
