import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { observedTicks, readOwnedNodeMetrics } from './node-runit-probes.ts';

let clockTicks: number | null | undefined;

function ticksPerSecond(): number | null {
  if (clockTicks !== undefined) return clockTicks;
  clockTicks = null;
  // No assumed USER_HZ and no new package installation. An unavailable
  // clock query only means that elapsed process time cannot be measured.
  for (const executable of [
    '/data/data/com.termux/files/usr/bin/getconf',
    '/system/bin/getconf',
    '/usr/bin/getconf',
  ]) {
    try {
      const output = execFileSync(executable, ['CLK_TCK'], {
        encoding: 'utf8',
        timeout: 500,
        maxBuffer: 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      const value = Number(output);
      if (/^\d+$/.test(output) && Number.isSafeInteger(value) && value > 0) {
        clockTicks = value;
        break;
      }
    } catch {
      // The platform may not provide getconf.
    }
  }
  return clockTicks;
}

export function pythonElapsedSeconds(
  startTicks: string,
  rate: number | null,
  bootSeconds: number,
): number | null {
  if (!/^\d+$/.test(startTicks) || !rate || !Number.isSafeInteger(rate) || rate < 1)
    return null;
  const ticks = Number(startTicks);
  const elapsed = bootSeconds - ticks / rate;
  return Number.isSafeInteger(ticks) && Number.isFinite(elapsed) && elapsed >= 0
    ? Math.floor(elapsed)
    : null;
}

/** Presentation only: an already-attested foreground session leader, not the
 * total resident memory of the guest or all of its application workers. */
export function readPythonProcessMetrics(proof: { pid: number; startTicks: string }) {
  try {
    if (
      !Number.isSafeInteger(proof.pid) ||
      proof.pid <= 1 ||
      lstatSync('/proc/' + proof.pid).uid !== process.getuid?.() ||
      observedTicks(proof.pid) !== proof.startTicks
    )
      return null;
    let uptime: number | null = null;
    try {
      const raw = readFileSync('/proc/uptime', 'utf8').trim().split(/\s+/)[0];
      if (raw && /^\d+(?:\.\d+)?$/.test(raw))
        uptime = pythonElapsedSeconds(proof.startTicks, ticksPerSecond(), Number(raw));
    } catch {
      // Android may deny the uptime read.
    }
    return readOwnedNodeMetrics({ pid: proof.pid, ticks: proof.startTicks }, uptime);
  } catch {
    return null;
  }
}
