import { spawn } from 'node:child_process';
import {
  closeSync,
  fsyncSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';
import { processGroupAbsent } from './managed-process-guards.ts';
import { checkedDirectory } from './node-runit-storage.ts';
import type { PythonLaunchPlan } from './python-launch-plan.ts';

interface SessionIdentity {
  pid: number;
  startTicks: string;
}

function readSession(pid: number): SessionIdentity | null {
  try {
    const folder = '/proc/' + pid;
    if (lstatSync(folder).uid !== process.getuid?.()) return null;
    const raw = readFileSync(folder + '/stat', 'utf8');
    const fields = raw
      .slice(raw.lastIndexOf(')') + 2)
      .trim()
      .split(/\s+/);
    const startTicks = fields[19];
    if (
      Number(fields[2]) !== pid ||
      Number(fields[3]) !== pid ||
      !startTicks ||
      !/^\d+$/.test(startTicks)
    )
      return null;
    return { pid, startTicks };
  } catch {
    return null;
  }
}

function groupAbsent(pid: number): boolean {
  return processGroupAbsent(pid, (group) => {
    try {
      process.kill(-group, 0);
      return 'present';
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'absent' : 'unknown';
    }
  });
}

/**
 * One foreground child session, no restart policy. The owning runit adapter
 * supplies an attested plan, clean resolved environment, and owned marker path.
 * Uncertain termination leaves the marker in place and prevents a new launch.
 */
export async function runPythonForeground(
  plan: PythonLaunchPlan,
  marker: string,
  stop: AbortSignal,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (stop.aborted) throw new Error('Foreground launch already cancelled');
  if (!path.isAbsolute(marker) || path.normalize(marker) !== marker)
    throw new RangeError('Expected an owned session marker path');
  checkedDirectory(path.dirname(marker));
  const fd = openSync(marker, 'wx', 0o600);
  try {
    const inode = fstatSync(fd);
    writeSync(fd, JSON.stringify({ state: 'starting' }) + '\n');
    fsyncSync(fd);
    const child = spawn(plan.executable, plan.args, {
      cwd: plan.cwd,
      env: plan.environment,
      detached: true,
      shell: false,
      stdio: 'inherit',
    });
    let signalError: Error | null = null;
    let sent = false;
    const pid = child.pid;
    const identity = pid === undefined ? null : readSession(pid);
    const completion = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
      (resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve({ code, signal }));
      },
    );
    // Observe rejection even if initial identity verification fails.
    void completion.catch(() => undefined);
    if (!identity || pid === undefined) throw new Error('Child session identity unverified');
    writeSync(fd, JSON.stringify({ state: 'running', ...identity }) + '\n');
    fsyncSync(fd);

    const relayTerm = (): void => {
      if (sent) return;
      sent = true;
      if (readSession(pid)?.startTicks !== identity.startTicks) {
        if (!groupAbsent(pid)) signalError = new Error('Child session identity changed');
        return;
      }
      try {
        process.kill(-pid, 'SIGTERM');
      } catch (error) {
        if (!groupAbsent(pid))
          signalError = error instanceof Error ? error : new Error('Child session stop failed');
      }
    };
    stop.addEventListener('abort', relayTerm, { once: true });
    try {
      if (stop.aborted) relayTerm();
      const result = await completion;
      if (signalError) throw signalError;
      const deadline = performance.now() + 10000;
      while (!groupAbsent(pid) && performance.now() < deadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 250));
      }
      if (!groupAbsent(pid)) throw new Error('Child session exit unverified');
      const current = lstatSync(marker);
      if (current.ino !== inode.ino || current.dev !== inode.dev)
        throw new Error('Session marker identity changed');
      unlinkSync(marker);
      return result;
    } finally {
      stop.removeEventListener('abort', relayTerm);
    }
  } finally {
    closeSync(fd);
  }
}
