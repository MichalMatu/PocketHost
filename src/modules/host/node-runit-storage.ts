import { randomUUID } from 'node:crypto';
import {
  constants,
  fstatSync,
  lstatSync,
  openSync,
  closeSync,
  readFileSync,
  realpathSync,
  type Stats,
} from 'node:fs';
import path from 'node:path';
import { writeAtomicReplacement } from './atomic-replacement.ts';

/** Owned runtime file primitives. Preserve canonical path and inode checks. */
export function checkedDirectory(folder: string): void {
  const s = lstatSync(folder);
  if (
    !s.isDirectory() ||
    s.isSymbolicLink() ||
    realpathSync(folder) !== folder ||
    s.uid !== process.getuid?.()
  )
    throw new Error('Untrusted Node runtime directory');
}
export function privateText(filename: string, max = 16384): string {
  const s = lstatSync(filename);
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    s.nlink !== 1 ||
    s.uid !== process.getuid?.() ||
    (s.mode & 0o077) !== 0 ||
    s.size > max
  )
    throw new Error('Untrusted Node runtime file');
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const current = fstatSync(fd);
    if (
      !current.isFile() ||
      current.nlink !== 1 ||
      current.ino !== s.ino ||
      current.dev !== s.dev ||
      current.uid !== s.uid ||
      (current.mode & 0o077) !== 0 ||
      current.size > max
    )
      throw new Error('Node runtime file changed during verification');
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}
export function absent(name: string): boolean {
  try {
    lstatSync(name);
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw error;
  }
}
export function atomic(folder: string, name: string, content: string, mode = 0o600): void {
  checkedDirectory(folder);
  const target = path.join(folder, name);
  if (!absent(target)) privateText(target);
  const temp = path.join(folder, '.node-' + randomUUID());
  writeAtomicReplacement(temp, target, content, { mode });
}

function sameSupervisorInode(before: Stats, after: Stats): boolean {
  return before.dev === after.dev && before.ino === after.ino && before.uid === after.uid;
}

export function fifoProof(file: string): Stats {
  checkedDirectory(path.dirname(file));
  const proof = lstatSync(file);
  if (!proof.isFIFO() || proof.uid !== process.getuid?.() || proof.nlink !== 1)
    throw new Error('Runit supervisor evidence unavailable');
  return proof;
}

// Opening the exact runit ok FIFO for nonblocking write without writing any
// bytes distinguishes a listening supervisor from an exited one (ENXIO).
export function supervisorListening(file: string, proof: Stats): boolean {
  if (!sameSupervisorInode(proof, fifoProof(file)))
    throw new Error('Runit supervisor identity changed');
  let fd: number;
  try {
    fd = openSync(file, constants.O_WRONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === 'ENXIO' &&
      sameSupervisorInode(proof, fifoProof(file))
    )
      return false;
    throw error;
  }
  try {
    if (!sameSupervisorInode(proof, fstatSync(fd)) || !sameSupervisorInode(proof, fifoProof(file)))
      throw new Error('Runit supervisor identity changed');
    return true;
  } finally {
    closeSync(fd);
  }
}
