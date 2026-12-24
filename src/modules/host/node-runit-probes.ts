import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { parseNodeDirectEntrypoint } from '../../shared/node-dependency-plan.ts';
import { FIRST_PORT, PORT_COUNT, PREFIX, type RuntimeRecord } from './node-runit-records.ts';

function quote(input: string): string {
  return "'" + input.replaceAll("'", "'\\''") + "'";
}
export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
export function nodeLogRun(logFolder: string): string {
  return (
    '#!' +
    PREFIX +
    '/bin/sh\nexec ' +
    quote(PREFIX + '/bin/svlogd') +
    ' -tt ' +
    quote(logFolder) +
    '\n'
  );
}
/** A clean env blocks accidental inheritance of PocketHost admin credentials. */
export function runScript(
  folder: string,
  port: number,
  readinessNonce: string,
  environment: Record<string, string> = {},
  entrypoint = 'server.mjs',
): string {
  if (
    !path.isAbsolute(folder) ||
    parseNodeDirectEntrypoint('node ' + entrypoint) !== entrypoint ||
    !Number.isSafeInteger(port) ||
    port < FIRST_PORT ||
    port >= FIRST_PORT + PORT_COUNT ||
    !/^[a-f0-9]{48}$/.test(readinessNonce)
  ) {
    throw new RangeError('Invalid owned Node process launch');
  }
  const applicationEnvironment = Object.entries(environment)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => {
      if (
        (!/^APP_[A-Z][A-Z0-9_]{0,59}$/.test(name) && name !== 'POCKETHOST_DATA_DIR') ||
        typeof value !== 'string' ||
        Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
        value.length > 1024
      )
        throw new RangeError('Invalid application launch environment');
      return ' ' + name + '=' + quote(value);
    })
    .join('');
  const project = path.basename(path.dirname(path.dirname(folder)));
  const instrument =
    /^node-[a-f0-9]{32}$/.test(project) &&
    folder ===
      path.join(
        os.homedir(),
        'PocketHost-NodeProjects',
        project,
        'releases',
        path.basename(folder),
      );
  const preload = path.join(import.meta.dirname, 'traffic-node-preload.mjs');
  const trafficEnv = instrument
    ? ' POCKETHOST_TRAFFIC_ID=' +
      quote(project) +
      ' POCKETHOST_TRAFFIC_ROOT=' +
      quote(path.join(os.homedir(), '.local', 'state', 'pockethost', 'traffic-v1'))
    : '';
  const args = instrument
    ? '\nset --\nif [ -r ' +
      quote(preload) +
      ' ]; then set -- --import ' +
      quote(preload) +
      '; fi\n'
    : '\nset --\n';
  return (
    '#!' +
    PREFIX +
    '/bin/sh\nset -eu\ncd ' +
    quote(folder) +
    args +
    'exec ' +
    quote(PREFIX + '/bin/env') +
    ' -i' +
    ' PATH=' +
    quote(PREFIX + '/bin') +
    ' HOME=' +
    quote(folder) +
    ' TMPDIR=' +
    quote(PREFIX + '/tmp') +
    ' NODE_ENV=' +
    quote('production') +
    ' PORT=' +
    quote(String(port)) +
    ' POCKETHOST_READINESS_NONCE=' +
    quote(readinessNonce) +
    trafficEnv +
    applicationEnvironment +
    ' ' +
    quote(PREFIX + '/bin/node') +
    ' "$@" ' +
    quote(path.join(folder, entrypoint)) +
    '\n'
  );
}
export function observedTicks(pid: number): string | null {
  try {
    const raw = readFileSync('/proc/' + pid + '/stat', 'utf8');
    const ticks = raw
      .slice(raw.lastIndexOf(')') + 2)
      .trim()
      .split(/\s+/)[19];
    return ticks && /^\d+$/.test(ticks) ? ticks : null;
  } catch {
    return null;
  }
}
/** Presentation only; recheck the already-attested PID around the RSS read. */
export function readOwnedNodeMetrics(
  proof: { pid: number; ticks: string },
  uptimeSeconds: number | null,
) {
  if (observedTicks(proof.pid) !== proof.ticks) return null;
  let memoryBytes: number | null = null;
  try {
    const rss = /^VmRSS:\s+(\d+)\s+kB/m.exec(
      readFileSync('/proc/' + proof.pid + '/status', 'utf8'),
    );
    const bytes = rss ? Number(rss[1]) * 1024 : NaN;
    if (Number.isSafeInteger(bytes) && bytes >= 0) memoryBytes = bytes;
  } catch {
    // Android may deny RSS access.
  }
  return observedTicks(proof.pid) === proof.ticks
    ? { pid: proof.pid, startTicks: proof.ticks, memoryBytes, uptimeSeconds }
    : null;
}
export function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 250));
}

/** Read-only fixed command; never wait longer than the remaining polling budget. */
export function readUnitStatusAsync(service: string, deadline: number): Promise<string | null> {
  const timeout = Math.floor(Math.min(1500, deadline - performance.now()));
  if (timeout <= 0) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      PREFIX + '/bin/sv',
      ['status', service],
      { shell: false, encoding: 'utf8', timeout, maxBuffer: 2048 },
      (error, stdout) => resolve(error || performance.now() >= deadline ? null : stdout),
    );
  });
}

/** A single monotonic deadline covers all attempts and pauses; late success is not evidence. */
export async function pollOwnedNode<T>(
  attempt: (deadline: number) => Promise<T | null>,
  maxAttempts: number,
  budgetMs: number,
  now = () => performance.now(),
  wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<T | null> {
  const deadline = now() + budgetMs;
  for (let n = 0; n < maxAttempts && now() < deadline; n++) {
    const result = await attempt(deadline);
    const remaining = Math.floor(deadline - now());
    if (remaining <= 0) return null;
    if (result !== null) return result;
    if (n + 1 < maxAttempts) await wait(Math.min(250, remaining));
  }
  return null;
}
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = createServer();
    s.once('error', () => resolve(false));
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
  });
}
/** Reserve unused fixed-pool loopback ports. */
export async function selectUnreservedNodePort(
  reserved: ReadonlySet<number>,
  free: (port: number) => Promise<boolean>,
): Promise<number> {
  for (let port = FIRST_PORT; port < FIRST_PORT + PORT_COUNT; port++) {
    if (!reserved.has(port) && (await free(port))) return port;
  }
  throw new Error('No unreserved loopback Node port');
}
/** A missing HTTP observation is unknown, not an observed negative response. */
export function observeOwnedNodeReadiness(
  port: number,
  nonce: string,
  timeoutMs: number,
  idleMs = timeoutMs,
): Promise<boolean | null> {
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535 || !/^[a-f0-9]{48}$/.test(nonce))
    throw new RangeError('Unsafe Node readiness probe');
  return new Promise((resolve) => {
    const request = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/__pockethost/ready',
        timeout: idleMs,
        signal: AbortSignal.timeout(timeoutMs),
        agent: false,
      },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200 && response.headers['x-pockethost-ready'] === nonce);
      },
    );
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
  });
}
/** Lifecycle admission still requires a positive response within its existing budget. */
export function probeOwnedNodeReadiness(
  port: number,
  nonce: string,
  timeoutMs = 1500,
): Promise<boolean> {
  return observeOwnedNodeReadiness(port, nonce, timeoutMs, 600).then((ready) => ready === true);
}
/** Bounded local HTTP observation. Never forwards admin headers or exposes HTML execution. */
export function readBoundedNodePreview(port: number): Promise<string> {
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
    throw new RangeError('Invalid local preview port');
  return new Promise((resolve, reject) => {
    const request = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/',
        agent: false,
        timeout: 1500,
        signal: AbortSignal.timeout(3000),
        headers: { accept: 'text/plain, text/html' },
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.destroy();
          reject(new Error('Node preview returned non-success status'));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        response.on('data', (part: Buffer | string) => {
          const bytes = Buffer.isBuffer(part) ? part : Buffer.from(part);
          total += bytes.length;
          if (total > 8192) {
            request.destroy(new Error('Node preview response exceeds safe budget'));
            return;
          }
          chunks.push(bytes);
        });
        response.once('end', () => {
          const clean = Buffer.concat(chunks)
            .toString('utf8')
            .split('')
            .filter((character) => {
              const code = character.charCodeAt(0);
              return (code > 31 && code !== 127) || code === 9 || code === 10;
            })
            .join('');
          resolve(clean);
        });
        response.once('error', reject);
      },
    );
    request.once('timeout', () => request.destroy(new Error('Node preview timeout')));
    request.once('error', reject);
  });
}

/** A missing proc read alone is not proof of process absence. */
export function nodePidAbsent(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid < 2) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

/** A checked Start never adopts an unknown process or replays an unresolved attempt. */
export function nodeResumeAllowed(state: RuntimeRecord, automatic: boolean): boolean {
  if (!automatic && state.recovery?.pending) return false;
  return automatic || state.desired === 'running'
    ? !!state.process && nodePidAbsent(state.process.pid)
    : state.process === null;
}
