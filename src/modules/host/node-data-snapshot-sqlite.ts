import { spawnSync } from 'node:child_process';
import type { NodeProjectDataScope } from './node-project-data-scope.ts';

// Fixed read-only query on private, detached files only. A single child bounds
// the aggregate runtime and native SQLite heap; no SQL or path comes from HTTP.
const reader = `
import { DatabaseSync } from 'node:sqlite';
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
for (const filename of JSON.parse(readFileSync(0, 'utf8'))) {
  // SQLite can treat a zero-byte file as an empty database. A checked
  // backup must contain a real, initialized standalone database image.
  const header = Buffer.alloc(100);
  const fd = openSync(filename, 'r');
  try {
    if (readSync(fd, header, 0, header.length, 0) !== header.length ||
        !header.subarray(0, 15).equals(Buffer.from('SQLite format 3')) ||
        header[15] !== 0 ||
        ![1, 2].includes(header[18]) || ![1, 2].includes(header[19])) {
      process.exitCode = 1;
    }
  } finally {
    closeSync(fd);
  }
  if (process.exitCode) break;
  const target = pathToFileURL(filename);
  target.search = 'immutable=1&mode=ro';
  const db = new DatabaseSync(target, { readOnly: true, allowExtension: false });
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA hard_heap_limit=16777216');
    const rows = db.prepare('PRAGMA integrity_check(1)').all();
    if (rows.length !== 1 || rows[0].integrity_check !== 'ok') process.exitCode = 1;
  } finally {
    db.close();
  }
  if (process.exitCode) break;
}
`;

/** Conservative MVP: only standalone SQLite files in the declared db category. */
export function verifyDetachedSqlite(
  scope: NodeProjectDataScope,
  projectId: string,
  retained = false,
): void {
  const { files } = scope.inspectSqliteFiles(projectId, retained);
  if (!files.length) return;
  if (files.some((file) => !/\.(?:db|sqlite|sqlite3)$/i.test(file.relative))) {
    throw new Error('SQLite backup requires standalone database files without sidecars');
  }
  const result = spawnSync(
    process.execPath,
    ['--max-old-space-size=48', '--input-type=module', '-e', reader],
    {
      input: JSON.stringify(files.map((file) => file.absolute)),
      encoding: 'utf8',
      timeout: 5000,
      killSignal: 'SIGKILL',
      maxBuffer: 4096,
      shell: false,
    },
  );
  if (result.error || result.status !== 0) {
    throw new Error('Detached SQLite integrity check failed or unavailable');
  }
}
