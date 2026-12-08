import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import {
  sameProcessIdentity,
  type ProcessInventory,
  type ProcessObservation,
} from '../../shared/observability.ts';
import { readProcessInventoryAsync } from './observability-probes.ts';

const execFileAsync = promisify(execFile);
const PYTHON = '/data/data/com.termux/files/usr/bin/python3';
type ProcessClock = { ticksPerSecond: number };

export function parseProcessClock(raw: string, uptime: number): ProcessClock | null {
  const fields = raw.trim().split(/\s+/);
  if (
    fields.length !== 2 ||
    !/^\d{1,7}$/.test(fields[0] ?? '') ||
    !/^\d+(?:\.\d+)?$/.test(fields[1] ?? '')
  )
    return null;
  const ticksPerSecond = Number(fields[0]);
  const boot = Number(fields[1]);
  if (
    !Number.isSafeInteger(ticksPerSecond) ||
    ticksPerSecond < 1 ||
    ticksPerSecond > 1_000_000 ||
    !Number.isFinite(boot) ||
    boot <= 0 ||
    !Number.isFinite(uptime) ||
    uptime <= 0 ||
    Math.abs(boot - uptime) > 5
  )
    return null;
  return { ticksPerSecond };
}

/** Optional existing local interpreter, fixed args, bounded output; never install a dependency. */
async function readClock(): Promise<ProcessClock | null> {
  try {
    const { stdout } = await execFileAsync(
      PYTHON,
      [
        '-I',
        '-S',
        '-B',
        '-c',
        'import os,time; print(os.sysconf("SC_CLK_TCK"), time.clock_gettime(time.CLOCK_BOOTTIME))',
      ],
      { timeout: 1500, maxBuffer: 256, encoding: 'utf8', shell: false },
    );
    return parseProcessClock(stdout, os.uptime());
  } catch {
    return null;
  }
}

/** 100% = one logical CPU; neither lifetime average nor normalized device CPU. */
export function processCpuPercent(
  before: number,
  after: number,
  elapsedMs: number,
  ticksPerSecond: number,
): number | null {
  if (
    !Number.isSafeInteger(before) ||
    !Number.isSafeInteger(after) ||
    before < 0 ||
    after < before ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 100 ||
    elapsedMs > 3000 ||
    !Number.isSafeInteger(ticksPerSecond) ||
    ticksPerSecond <= 0 ||
    ticksPerSecond > 1_000_000
  )
    return null;
  const percent = (100_000 * (after - before)) / (ticksPerSecond * elapsedMs);
  return Number.isFinite(percent) && percent <= 10_000 ? Math.round(percent * 10) / 10 : null;
}

function elapsedProcessSeconds(process: ProcessObservation, uptime: number, clock: ProcessClock) {
  const start = Number(process.startTicks);
  const elapsed = uptime - start / clock.ticksPerSecond;
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    !Number.isFinite(elapsed) ||
    elapsed < 0 ||
    !Number.isSafeInteger(Math.floor(elapsed))
  )
    return null;
  return Math.floor(elapsed);
}

type SampleOptions = {
  enumerate?: () => string[] | Promise<string[]>;
  read?: (path: string) => string | Promise<string>;
  monotonic?: () => number;
  uptime?: () => number;
  clock?: () => Promise<ProcessClock | null>;
  pause?: () => Promise<void>;
  now?: () => string;
  selfPid?: number;
};

/** Foreground-only bounded samples. A per-PID monotonic stamp accompanies each stat read. */
export async function readSampledProcessInventory({
  enumerate = () => readdir('/proc'),
  read = (file) => readFile(file, 'utf8'),
  monotonic = () => performance.now(),
  uptime = () => os.uptime(),
  clock = readClock,
  pause = () => new Promise((done) => setTimeout(done, 250)),
  now = () => new Date().toISOString(),
  selfPid = process.pid,
}: SampleOptions = {}): Promise<ProcessInventory> {
  const verified = await clock();
  const sample = async (includeStatus: boolean) => {
    const stamps = new Map<number, number>();
    const inventory = await readProcessInventoryAsync(
      enumerate,
      async (path) => {
        const value = await read(path);
        const pid = /^\/proc\/(\d+)\/stat$/.exec(path)?.[1];
        if (pid) stamps.set(Number(pid), monotonic());
        return value;
      },
      now(),
      selfPid,
      includeStatus,
    );
    return { inventory, stamps };
  };
  const first = await sample(!verified);
  if (!verified || first.inventory.state !== 'ok') {
    return {
      ...first.inventory,
      processes: first.inventory.processes.map((p) => ({
        ...p,
        cpuPercent: null,
        uptimeSeconds: null,
      })),
    };
  }
  const bootBefore = uptime();
  const timeBefore = monotonic();
  await pause();
  const second = await sample(true);
  const bootAfter = uptime();
  const timeAfter = monotonic();
  const clockStable =
    Number.isFinite(bootBefore) &&
    Number.isFinite(bootAfter) &&
    bootBefore > 0 &&
    bootAfter >= bootBefore &&
    Math.abs((bootAfter - bootBefore) * 1000 - (timeAfter - timeBefore)) <= 2000;
  const previous = new Map(first.inventory.processes.map((p) => [p.pid, p]));
  return {
    ...second.inventory,
    processes: second.inventory.processes.map((p) => {
      const old = previous.get(p.pid);
      const oldStamp = first.stamps.get(p.pid);
      const stamp = second.stamps.get(p.pid);
      const matched = old && sameProcessIdentity(old, p);
      return {
        ...p,
        cpuPercent:
          clockStable && matched && oldStamp !== undefined && stamp !== undefined
            ? processCpuPercent(old.cpuTicks, p.cpuTicks, stamp - oldStamp, verified.ticksPerSecond)
            : null,
        uptimeSeconds: clockStable ? elapsedProcessSeconds(p, bootAfter, verified) : null,
      };
    }),
  };
}
