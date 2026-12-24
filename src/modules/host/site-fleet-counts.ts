import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const MAX_FILE = 2 * 1024 * 1024;
const MAX_TOTAL = 8 * 1024 * 1024;

function directory(folder: string): void {
  const s = lstatSync(folder);
  if (!s.isDirectory() || s.isSymbolicLink() || realpathSync(folder) !== folder)
    throw new Error('Site directory not canonical or linked');
}

export function countStaticRelease(root: string): { files: number; bytes: number } {
  const pending = [root];
  let files = 0;
  let bytes = 0;
  while (pending.length) {
    const parent = pending.pop()!;
    directory(parent);
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Linked static asset rejected');
      const full = path.join(parent, entry.name);
      if (entry.isDirectory()) pending.push(full);
      else if (entry.isFile()) {
        const stat = lstatSync(full);
        if (stat.size > MAX_FILE || ++files > 100 || (bytes += stat.size) > MAX_TOTAL)
          throw new Error('Owned release asset budget exceeded');
      } else throw new Error('Unsafe static asset');
    }
  }
  return { files, bytes };
}
