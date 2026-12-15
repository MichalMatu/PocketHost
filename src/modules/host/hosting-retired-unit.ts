import path from 'node:path';
import { lstatSync, readdirSync } from 'node:fs';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { attestRetiredPythonSupervisors } from './python-project-retirement.ts';

function privateDirectory(folder: string) {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0) throw new Error('Unsafe retained hosting directory');
}

/** Generated unit metadata only. Never traverse a project, log or backup tree.
 * Unknown legacy supervisor artifacts block cleanup before any move. */
function verifyHostingUnitTree(unit: string, markers: readonly string[], detached: boolean) {
  privateDirectory(unit);
  const walk = (folder: string, allowed: ReadonlySet<string>, fifo: boolean) => {
    privateDirectory(folder);
    for (const name of readdirSync(folder)) {
      if (!allowed.has(name)) throw new Error('Unexpected retired hosting unit artifact');
      const file = path.join(folder, name);
      const stat = lstatSync(file);
      if (
        stat.uid !== process.getuid?.() ||
        stat.nlink !== 1 ||
        stat.isSymbolicLink() ||
        (!stat.isFile() && !(fifo && stat.isFIFO()))
      )
        throw new Error('Unsafe retired hosting unit artifact');
    }
  };
  const supervisor = new Set(['ok', 'control', 'lock', 'pid', 'status', 'stat']);
  const top = new Set(['down', 'run', 'log', 'supervise', ...markers]);
  for (const name of readdirSync(unit))
    if (!top.has(name)) throw new Error('Unexpected retired hosting unit artifact');
  for (const name of [...top].filter((name) => !['log', 'supervise'].includes(name))) {
    const file = path.join(unit, name);
    if (!absent(file)) privateText(file, 256 * 1024);
  }
  const log = path.join(unit, 'log');
  privateDirectory(log);
  if (readdirSync(log).sort().join(',') !== 'run,supervise')
    throw new Error('Unexpected retired hosting log unit artifact');
  privateText(path.join(log, 'run'));
  walk(path.join(unit, 'supervise'), supervisor, true);
  walk(path.join(log, 'supervise'), supervisor, true);
  if (detached) attestRetiredPythonSupervisors(unit);
}

export function verifyRetiredHostingUnitTree(unit: string, markers: readonly string[]) {
  verifyHostingUnitTree(unit, markers, true);
}

export function verifyActiveHostingUnitTree(unit: string, markers: readonly string[]) {
  verifyHostingUnitTree(unit, markers, false);
}
