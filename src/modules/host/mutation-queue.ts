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
