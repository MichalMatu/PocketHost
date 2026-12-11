import { existsSync, readFileSync, readlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import type { FleetProject, RecordOnDisk } from './site-fleet-contract.ts';

export const SITE_SCRIPT = path.resolve(import.meta.dirname, 'site-fleet-server.mjs');

export function ticks(pid: number): string | null {
  if (!Number.isSafeInteger(pid) || pid < 2) return null;
  try {
    const stat = readFileSync('/proc/' + pid + '/stat', 'utf8');
    const value = stat
      .slice(stat.lastIndexOf(')') + 2)
      .trim()
      .split(/\s+/)[19];
    return value && /^\d+$/.test(value) ? value : null;
  } catch {
    return null;
  }
}
/** Absence is proven only by ESRCH, not by an unreadable proc entry. */
export function pidAbsent(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}
export function present(pid: number): boolean {
  return existsSync('/proc/' + pid + '/stat');
}
export function owned(marker: RecordOnDisk, directoryPath: string): boolean {
  const child = marker.process;
  if (!child || ticks(child.pid) !== child.ticks) return false;
  try {
    const argv = readFileSync('/proc/' + child.pid + '/cmdline', 'utf8').split('\0');
    return (
      readlinkSync('/proc/' + child.pid + '/cwd') === directoryPath &&
      argv.includes(SITE_SCRIPT) &&
      argv.includes(marker.id) &&
      argv.includes(marker.instance) &&
      argv.includes(String(marker.port))
    );
  } catch {
    return false;
  }
}
export function state(marker: RecordOnDisk, dir: string): FleetProject['state'] {
  if (!marker.process) return 'stopped';
  if (owned(marker, dir)) return 'running';
  return present(marker.process.pid) ? 'unknown' : 'stopped';
}
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}
export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
