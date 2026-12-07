import fs from 'node:fs';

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
}
