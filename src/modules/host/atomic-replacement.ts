import fs from 'node:fs';
import path from 'node:path';

/** Rename succeeded; the visible revision must be read back before retrying. */
export class AtomicReplacementDurabilityError extends Error {
  readonly visible = true;
  constructor(cause: unknown) {
    super('Replacement is visible but directory durability is unconfirmed; reread before retry', {
      cause,
    });
    this.name = 'AtomicReplacementDurabilityError';
  }
}

/**
 * Replace a file via a caller-selected sibling staging path. The caller
 * retains all directory/target ownership checks. Only clean up a staging
 * file after our exclusive open succeeds; never remove a collision.
 */
export function writeAtomicReplacement(
  temporary: string,
  target: string,
  content: string,
  { mode = 0o600, flush = false }: { mode?: number; flush?: boolean } = {},
): void {
  const fd = fs.openSync(temporary, 'wx', mode);
  try {
    try {
      fs.writeFileSync(fd, content);
      if (flush) fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, target);
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Atomic replacement and cleanup failed');
    }
    throw error;
  }
  if (flush) {
    // The target is already visible. Never enter pre-rename cleanup or replay it.
    try {
      const directory = fs.openSync(
        path.dirname(target),
        fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW,
      );
      try {
        fs.fsyncSync(directory);
      } finally {
        fs.closeSync(directory);
      }
    } catch (error) {
      throw new AtomicReplacementDurabilityError(error);
    }
  }
}
