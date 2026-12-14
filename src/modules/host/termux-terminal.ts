import { spawn, type ChildProcess } from 'node:child_process';
import { createConnection, createServer } from 'node:net';
import { request } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PREFIX = '/data/data/com.termux/files/usr';
const PORT = 18798;
const BASE = '/terminal';
export interface TerminalPlan {
  executable: string;
  args: string[];
  port: number;
  url: string;
  env: Record<string, string>;
}
export function terminalLaunchPlan(): TerminalPlan {
  const home = os.homedir();
  return {
    executable: PREFIX + '/bin/ttyd',
    args: [
      '--interface',
      '127.0.0.1',
      '--port',
      String(PORT),
      '--writable',
      '--once',
      '--max-clients',
      '1',
      '--base-path',
      BASE,
      '--cwd',
      home,
      PREFIX + '/bin/bash',
      '-l',
    ],
    port: PORT,
    url: BASE + '/',
    env: {
      HOME: home,
      PREFIX,
      PATH: PREFIX + '/bin',
      TERM: 'xterm-256color',
      LANG: 'en_US.UTF-8',
      TMPDIR: PREFIX + '/tmp',
    },
  };
}
function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    let finished = false;
    const complete = (open: boolean) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve(open);
    };
    socket.once('connect', () => complete(true));
    const unverified = () => {
      if (finished) return;
      finished = true;
      socket.destroy();
      reject(new Error('Terminal loopback port state unverified'));
    };
    socket.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ECONNREFUSED') complete(false);
      else unverified();
    });
    socket.setTimeout(400, unverified);
  });
}
/** Manually launched one-client ttyd; no daemon, PID adoption or autostart. */
export class TermuxTerminal {
  private child: ChildProcess | null = null;
  private started: Promise<{ running: boolean; url: string | null }> | null = null;
  private remoteProfileId: string | null = null;
  private ready = false;
  private stopping: Promise<{ running: boolean; url: null }> | null = null;

  private readonly plan: TerminalPlan;

  constructor(plan = terminalLaunchPlan()) {
    this.plan = plan;
  }

  session(): string | null {
    return this.status().running ? this.remoteProfileId : null;
  }

  private childAlive(): boolean {
    return !!this.child && this.child.exitCode === null && this.child.signalCode === null;
  }

  status(): { running: boolean; url: string | null } {
    // During startup, a spawned child is not yet a usable terminal. After a
    // failed cleanup retain ownership so Stop remains available, without a URL.
    const running = this.childAlive() && (!this.started || this.ready);
    return { running, url: running && this.ready && !this.stopping ? this.plan.url : null };
  }

  private probePort(): Promise<boolean> {
    return portOpen(this.plan.port);
  }

  /** Recheck loopback reachability on demand; never adopt or stop another listener. */
  async observeStatus(): Promise<{ running: boolean; url: string | null }> {
    const child = this.child;
    const before = this.status();
    if (!before.url) return before;
    const open = await this.probePort().catch(() => false);
    const current = this.status();
    return {
      running: current.running,
      url: open && this.child === child ? current.url : null,
    };
  }
  async start(): Promise<{ running: boolean; url: string | null }> {
    if (this.stopping) throw new Error('Terminal is stopping');
    if (this.started) return this.started;
    if (this.status().running) return this.observeStatus();
    this.ready = false;
    this.started = this.startOnce();
    this.remoteProfileId = null;
    try {
      return await this.started;
    } finally {
      this.started = null;
    }
  }
  async startSSH(profile: {
    id: string;
    host: string;
    username: string;
    port: number;
  }): Promise<{ running: boolean; url: string | null }> {
    if (this.status().running || this.started || this.stopping)
      throw new Error('Terminal is already running; stop it before connecting');
    const args = [
      ...this.plan.args.slice(0, -2),
      PREFIX + '/bin/ssh',
      '-tt',
      '-p',
      String(profile.port),
      profile.username + '@' + profile.host,
    ];
    this.ready = false;
    this.started = this.startOnce(args);
    try {
      const result = await this.started;
      if (result.running) this.remoteProfileId = profile.id;
      return result;
    } finally {
      this.started = null;
    }
  }
  private async startOnce(
    args: string[] = this.plan.args,
  ): Promise<{ running: boolean; url: string | null }> {
    if (await portOpen(this.plan.port))
      throw new Error('Terminal port already in use; refusing to adopt an unknown listener');
    const child = spawn(this.plan.executable, args, {
      cwd: os.homedir(),
      env: this.plan.env,
      detached: false,
      stdio: 'ignore',
    });
    const ready = await new Promise<boolean>((resolve, reject) => {
      child.once('spawn', () => resolve(true));
      child.once('error', reject);
    }).catch(() => false);
    if (!ready) throw new Error('ttyd executable is missing or could not start');
    this.child = child;
    try {
      for (let count = 0; count < 22; count++) {
        if (child.exitCode !== null || child.signalCode !== null) break;
        if ((await portOpen(this.plan.port)) && this.childAlive()) {
          this.ready = true;
          return this.status();
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      throw new Error('ttyd failed to bind its dedicated loopback port');
    } catch (error) {
      // Retain the owned child if startup cleanup cannot be verified.
      await this.stopOnce();
      throw error;
    }
  }
  async stop(): Promise<{ running: boolean; url: null }> {
    if (this.started) throw new Error('Terminal is starting');
    if (this.stopping) return this.stopping;
    this.stopping = this.stopOnce();
    try {
      return await this.stopping;
    } finally {
      this.stopping = null;
    }
  }

  private async stopOnce(): Promise<{ running: boolean; url: null }> {
    const child = this.child;
    if (child) {
      // Only signal the child we launched. Never signal a listener discovered on the port.
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      const deadline = performance.now() + 4000;
      while (performance.now() < deadline) {
        if (
          (child.exitCode !== null || child.signalCode !== null) &&
          !(await portOpen(this.plan.port))
        ) {
          this.child = null;
          this.ready = false;
          this.remoteProfileId = null;
          return { running: false, url: null };
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('Terminal stop unconfirmed; refresh before retrying');
    }
    this.remoteProfileId = null;
    return { running: false, url: null };
  }
}

/** Real fresh-install qualification: disposable, non-writable loopback ttyd,
 * fixed inert child, HTTP and WebSocket handshakes, then verified stop.
 * Never starts the owner's shell, touches the production port or adopts a listener.
 */
export async function verifyTerminalRuntime(): Promise<void> {
  const listener = createServer();
  const port = await new Promise<number>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address();
      if (!address || typeof address === 'string') {
        listener.close(() => reject(new Error('Terminal probe port unavailable')));
        return;
      }
      listener.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
  if (port === PORT) throw new Error('Terminal probe port conflicts with production port');
  const scratch = mkdtempSync(path.join(PREFIX, 'tmp', 'pockethost-terminal-probe-'));
  const plan = terminalLaunchPlan();
  const terminal = new TermuxTerminal({
    ...plan,
    port,
    args: [
      '--interface',
      '127.0.0.1',
      '--port',
      String(port),
      '--once',
      '--max-clients',
      '1',
      '--base-path',
      BASE,
      '--cwd',
      scratch,
      PREFIX + '/bin/sleep',
      '15',
    ],
  });
  try {
    if (!(await terminal.start()).running) throw new Error('Terminal probe startup failed');
    const page = await fetch('http://127.0.0.1:' + port + BASE + '/', {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (page.status !== 200 || !page.headers.get('content-type')?.includes('text/html')) {
      await page.body?.cancel();
      throw new Error('Terminal probe HTTP failed');
    }
    await page.arrayBuffer();
    const key = randomBytes(16).toString('base64');
    const accept = createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');
    await new Promise<void>((resolve, reject) => {
      const probe = request({
        host: '127.0.0.1',
        port,
        path: BASE + '/ws',
        signal: AbortSignal.timeout(5000),
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Protocol': 'tty',
          'Sec-WebSocket-Key': key,
        },
      });
      probe.once('error', reject);
      probe.once('response', (response) => {
        response.destroy();
        reject(new Error('Terminal probe WebSocket refused'));
      });
      probe.once('upgrade', (response, socket) => {
        socket.destroy();
        if (
          response.statusCode !== 101 ||
          response.headers['sec-websocket-accept'] !== accept ||
          response.headers['sec-websocket-protocol'] !== 'tty'
        ) {
          reject(new Error('Terminal probe WebSocket unverified'));
          return;
        }
        resolve();
      });
      probe.end();
    });
  } finally {
    await cleanupTerminalProbe(terminal, port, scratch);
  }
}

async function cleanupTerminalProbe(
  terminal: TermuxTerminal,
  port: number,
  scratch: string,
): Promise<void> {
  const stopped = await terminal.stop();
  if (stopped.running || (await portOpen(port)))
    throw new Error('Terminal probe cleanup unconfirmed');
  rmdirSync(scratch);
}
