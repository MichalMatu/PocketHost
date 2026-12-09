import type { ChildProcess } from 'node:child_process';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  type BigIntStats,
} from 'node:fs';
import path from 'node:path';
import { captureManagedDescendants, type ManagedDescendant } from './managed-proc-tree.ts';
import { processGroupAbsent } from './managed-process-guards.ts';

type ProcessIdentity = { startTicks: string; parent: number; group: number; session: number };
type ProcessRead =
  { state: 'present'; identity: ProcessIdentity } | { state: 'absent' | 'unknown' };
type GroupRead = 'absent' | 'present' | 'unknown';
type Probes = {
  read: (pid: number) => ProcessRead;
  children: (pid: number) => string | null;
  snapshot?: (pid: number) => ManagedDescendant[] | null;
  group: (pid: number) => GroupRead;
  pidAbsent: (pid: number) => boolean;
};
type OwnedChild = Pick<ChildProcess, 'pid' | 'exitCode' | 'signalCode'>;

function readOwnedProcess(pid: number): ProcessRead {
  if (!Number.isSafeInteger(pid) || pid <= 1) return { state: 'unknown' };
  const directory = '/proc/' + pid;
  try {
    const stat = lstatSync(directory);
    if (!stat.isDirectory() || stat.uid !== process.getuid?.()) return { state: 'unknown' };
  } catch (error) {
    return { state: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'unknown' };
  }
  try {
    const stat = readFileSync(directory + '/stat', 'utf8');
    const start = stat.indexOf(' (');
    const end = stat.lastIndexOf(') ');
    if (stat.length > 4096 || start < 1 || end <= start || Number(stat.slice(0, start)) !== pid)
      return { state: 'unknown' };
    const fields = stat
      .slice(end + 2)
      .trim()
      .split(/\s+/);
    const parent = Number(fields[1]);
    const group = Number(fields[2]);
    const session = Number(fields[3]);
    const startTicks = fields[19];
    if (
      !Number.isSafeInteger(parent) ||
      parent < 0 ||
      !Number.isSafeInteger(group) ||
      group < 1 ||
      !Number.isSafeInteger(session) ||
      session < 1 ||
      !startTicks ||
      !/^[1-9]\d{0,23}$/.test(startTicks)
    )
      return { state: 'unknown' };
    return { state: 'present', identity: { parent, group, session, startTicks } };
  } catch {
    return { state: 'unknown' };
  }
}

function readOwnedChildren(pid: number): string | null {
  try {
    const directory = '/proc/' + pid + '/task';
    const threads = readdirSync(directory);
    if (
      !threads.length ||
      threads.length > 64 ||
      threads.some((thread) => !/^[1-9]\d*$/.test(thread))
    )
      return null;
    const children = threads
      .map((thread) => readFileSync(directory + '/' + thread + '/children', 'utf8').trim())
      .join(' ')
      .trim();
    return children.length <= 4096 ? children : null;
  } catch {
    return null;
  }
}

/** Android kernels may omit task/children. Fall back to a bounded snapshot
 * of same-UID proc stat records, using PPID and session membership. Never
 * infer an empty tree from an unreadable listing. */
export function snapshotOwnedDescendants(leader: number): ManagedDescendant[] | null {
  try {
    const uid = process.getuid?.();
    if (uid === undefined) return null;
    const entries = readdirSync('/proc');
    if (entries.length > 4096) return null;
    const records = new Map<number, ProcessIdentity>();
    for (const entry of entries) {
      if (!/^[1-9]\d*$/.test(entry)) continue;
      const pid = Number(entry);
      if (!Number.isSafeInteger(pid) || pid <= 1) continue;
      let owner: number;
      try {
        owner = lstatSync('/proc/' + entry).uid;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        return null;
      }
      if (owner !== uid) continue;
      const observed = readOwnedProcess(pid);
      if (observed.state === 'absent') continue;
      if (observed.state !== 'present' || records.size >= 512) return null;
      records.set(pid, observed.identity);
    }
    const root = records.get(leader);
    if (!root || root.group !== leader || root.session !== leader) return null;
    const descendants = captureManagedDescendants(
      leader,
      (pid) =>
        [...records]
          .filter(([, identity]) => identity.parent === pid)
          .map(([member]) => member)
          .join(' '),
      (pid) => records.get(pid)?.startTicks ?? null,
    );
    if (!descendants) return null;
    const members = new Map(descendants.map((member) => [member.pid, member]));
    // Include reparented members of the same original session as well.
    for (const [pid, identity] of records) {
      if (pid === leader || identity.session !== leader) continue;
      if (identity.group !== leader) return null;
      members.set(pid, { pid, startTicks: identity.startTicks });
    }
    if (members.size > 64) return null;
    return [...members.values()];
  } catch {
    return null;
  }
}

const hostProbes: Probes = {
  read: readOwnedProcess,
  children: readOwnedChildren,
  snapshot: snapshotOwnedDescendants,
  pidAbsent: (pid) => {
    try {
      process.kill(pid, 0);
      return false;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ESRCH';
    }
  },
  group: (pid) => {
    try {
      process.kill(-pid, 0); // Existence observation only; never signal an orphan.
      return 'present';
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'absent' : 'unknown';
    }
  },
};

/** Same-panel witness for a freshly spawned detached child. Inaccessible
 * procfs, an unverified leader or escaped observed descendant means HOLD.
 * Trusted build scripts are not OS-sandboxed. */
export function watchNodeOperation(child: OwnedChild, probes: Probes = hostProbes) {
  const pid = child.pid ?? 0;
  const initial = probes.read(pid);
  const ownGroup = (observed: ProcessRead) =>
    observed.state === 'present' &&
    observed.identity.group === pid &&
    observed.identity.session === pid;
  const sameLeader = () => {
    const current = probes.read(pid);
    return (
      initial.state === 'present' &&
      ownGroup(initial) &&
      current.state === 'present' &&
      ownGroup(current) &&
      current.identity.startTicks === initial.identity.startTicks
    );
  };
  let descendants: ManagedDescendant[] | null = null;
  let closed = false;
  let onClose: (() => void) | undefined;
  return {
    beforeTerminate() {
      if (child.exitCode !== null || child.signalCode !== null || !sameLeader()) return;
      const observed =
        captureManagedDescendants(
          pid,
          (member) => (ownGroup(probes.read(member)) ? probes.children(member) : null),
          (member) => {
            const value = probes.read(member);
            return value.state === 'present' && ownGroup(value) ? value.identity.startTicks : null;
          },
        ) ??
        probes.snapshot?.(pid) ??
        null;
      if (
        observed &&
        sameLeader() &&
        observed.every(({ pid: member, startTicks }) => {
          const value = probes.read(member);
          return (
            value.state === 'present' && ownGroup(value) && value.identity.startTicks === startTicks
          );
        })
      )
        descendants = observed;
    },
    eligible: () => descendants !== null,
    maySignal: () => child.exitCode === null && child.signalCode === null && sameLeader(),
    noteClose() {
      closed = true;
      onClose?.();
    },
    onClose(callback: () => void) {
      onClose = callback;
    },
    canRecover() {
      return (
        descendants !== null &&
        closed &&
        (child.exitCode !== null || child.signalCode !== null) &&
        processGroupAbsent(pid, probes.group) &&
        descendants.every(({ pid: member, startTicks }) => {
          const value = probes.read(member);
          return (
            (value.state === 'absent' && probes.pidAbsent(member)) ||
            (value.state === 'present' && value.identity.startTicks !== startTicks)
          );
        })
      );
    },
  };
}

type Completion = ReturnType<typeof watchNodeOperation>;

export class NodeScratchCompletionUnknown extends Error {
  readonly completion: Completion;
  readonly failureMessage: string;

  constructor(failureMessage: string, completion: Completion) {
    super(failureMessage + '; termination unverified; manual reconciliation required');
    this.failureMessage = failureMessage;
    this.completion = completion;
  }
}

/** Fixed npm invocations share the existing bounds and termination policy.
 * Recovery never repeats the command or signals an independently found PID. */
export async function awaitNodeOperation(
  child: ChildProcess,
  options: {
    timeoutMs: number;
    outputLimit: number;
    failureMessage: string;
    unavailableMessage: string;
  },
  probes: Probes = hostProbes,
): Promise<void> {
  const completion = watchNodeOperation(child, probes);
  await new Promise<void>((resolve, reject) => {
    let output = 0;
    let failed = false;
    let closeDeadline: ReturnType<typeof setTimeout> | undefined;
    const unverified = () => new NodeScratchCompletionUnknown(options.failureMessage, completion);
    const terminate = () => {
      if (failed) return;
      failed = true;
      clearTimeout(timeout);
      completion.beforeTerminate();
      closeDeadline = setTimeout(() => {
        reject(unverified());
        child.stdout?.destroy();
        child.stderr?.destroy();
      }, 5_000);
      if (!completion.maySignal()) return;
      if (child.pid && child.pid > 1) {
        try {
          process.kill(-child.pid, 'SIGKILL');
          return;
        } catch {
          // Existing fallback to our freshly spawned child only.
        }
      }
      if (!completion.maySignal()) return;
      try {
        child.kill('SIGKILL');
      } catch {
        // The close deadline still bounds the operation if signalling fails.
      }
    };
    const timeout = setTimeout(terminate, options.timeoutMs);
    const observe = (chunk: Buffer) => {
      output += chunk.byteLength;
      if (output > options.outputLimit) terminate();
    };
    child.stdout?.on('data', observe);
    child.stderr?.on('data', observe);
    child.once('error', (error) => {
      if (failed) return;
      if (child.pid) {
        terminate();
        return;
      }
      clearTimeout(timeout);
      reject(new Error(options.unavailableMessage, { cause: error }));
    });
    child.once('close', (status) => {
      clearTimeout(timeout);
      clearTimeout(closeDeadline);
      completion.noteClose();
      // Even early close after forced termination is not proof of group exit.
      if (failed) reject(unverified());
      else if (status !== 0) reject(new Error(options.failureMessage));
      else resolve();
    });
  });
}

type OwnedPath = { name: string; fd: number; directory: boolean };
type Scratch = { root: string; paths: OwnedPath[] };
const LOCK = '.node-ports.lock';
const SCRATCH = /^\.node-(?:build|packages|lock)-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const pending = new Map<string, { scratch: Scratch; completion: Completion }>();

function privatePath(stat: BigIntStats, directory: boolean): boolean {
  const uid = process.getuid?.();
  return (
    uid !== undefined &&
    stat.uid === BigInt(uid) &&
    (stat.mode & 0o077n) === 0n &&
    (directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1n && stat.size === 0n)
  );
}

function samePath(a: BigIntStats, b: BigIntStats, directory: boolean): boolean {
  return (
    privatePath(a, directory) && privatePath(b, directory) && a.dev === b.dev && a.ino === b.ino
  );
}

function matches(entry: OwnedPath): boolean {
  return (
    realpathSync(entry.name) === entry.name &&
    samePath(
      fstatSync(entry.fd, { bigint: true }),
      lstatSync(entry.name, { bigint: true }),
      entry.directory,
    )
  );
}

export function releaseNodeScratch(scratch: Scratch | null): void {
  if (!scratch) return;
  for (const entry of scratch.paths) {
    try {
      closeSync(entry.fd);
    } catch {
      // Only our witness descriptor is closed; never remove a marker here.
    }
  }
}

/** Keep original descriptors open to prevent inode reuse from passing a
 * later path check. The caller still owns its original exclusive lock fd. */
export function captureNodeScratch(
  root: string,
  workspace: string,
  lockFd: number,
): Scratch | null {
  const project = path.dirname(workspace);
  const lock = path.join(root, LOCK);
  if (
    path.dirname(project) !== root ||
    !/^node-[a-f0-9]{32}$/.test(path.basename(project)) ||
    !SCRATCH.test(path.basename(workspace))
  )
    return null;
  const scratch: Scratch = { root, paths: [] };
  try {
    const original = fstatSync(lockFd, { bigint: true });
    for (const [name, directory] of [
      [root, true],
      [project, true],
      [lock, false],
      [workspace, true],
    ] as const) {
      const fd = openSync(
        name,
        constants.O_RDONLY |
          constants.O_NOFOLLOW |
          constants.O_NONBLOCK |
          (directory ? constants.O_DIRECTORY : 0),
      );
      const entry = { name, fd, directory };
      scratch.paths.push(entry);
      if (
        !matches(entry) ||
        (!directory && !samePath(original, fstatSync(fd, { bigint: true }), false))
      )
        throw new Error('Unverified Node scratch witness');
    }
    return scratch;
  } catch {
    releaseNodeScratch(scratch);
    return null;
  }
}

/** No watchdog, legacy-lock recovery or automatic replay. Re-evaluate only
 * a retained same-panel operation after a late close or new admission. */
export function recoverPendingNodeScratch(root: string): boolean {
  const record = pending.get(root);
  if (!record) return false;
  let retain = false;
  try {
    const { scratch, completion } = record;
    if (!scratch.paths.every(matches)) return false;
    if (!completion.canRecover()) {
      retain = true;
      return false;
    }
    const workspace = scratch.paths[3];
    const lock = scratch.paths[2];
    if (!workspace || !lock || !scratch.paths.every(matches)) return false;
    rmSync(workspace.name, { recursive: true });
    if (!scratch.paths.slice(0, 3).every(matches)) return false;
    rmSync(lock.name);
    return true;
  } catch {
    return false;
  } finally {
    if (!retain) {
      pending.delete(root);
      releaseNodeScratch(record.scratch);
    }
  }
}

/** Takes ownership of the witness, including on refusal. */
export function deferNodeScratchRecovery(
  scratch: Scratch | null,
  error: NodeScratchCompletionUnknown,
): boolean {
  if (!scratch || !error.completion.eligible() || pending.has(scratch.root)) {
    releaseNodeScratch(scratch);
    return false;
  }
  pending.set(scratch.root, { scratch, completion: error.completion });
  error.completion.onClose(() => {
    recoverPendingNodeScratch(scratch.root);
  });
  return recoverPendingNodeScratch(scratch.root);
}
