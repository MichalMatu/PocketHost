import { spawn, type ChildProcess } from 'node:child_process';
import { createConnection } from 'node:net';
import { request } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import os from 'node:os';
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  unlinkSync,
  type Stats,
} from 'node:fs';
import { dirname, join } from 'node:path';

const PREFIX = '/data/data/com.termux/files/usr';
// One panel process owns its socket directory. Never reuse a previous process's listener.
export function terminalSocketPath(): string {
  return PREFIX + '/tmp/ph-tty-' + process.pid + '/t.sock';
}
const BASE = '/terminal';
export interface TerminalPlan {
  executable: string;
  args: string[];
  socketPath: string;
  url: string;
  env: Record<string, string>;
}
export function terminalLaunchPlan(): TerminalPlan {
  const home = os.homedir();
  const socketPath = terminalSocketPath();
  return {
    executable: PREFIX + '/bin/ttyd',
    args: [
      '--interface',
      socketPath,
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
    socketPath,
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
function socketOpen(path: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ path });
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
      reject(new Error('Terminal socket state unverified'));
    };
    socket.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ECONNREFUSED' || error.code === 'ENOENT') complete(false);
      else unverified();
    });
    socket.setTimeout(400, unverified);
  });
}
function socketStat(path: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function sameIdentity(left: Stats, right: Stats): boolean {
  return left.dev === right.dev && left.ino === right.ino && left.uid === right.uid;
}

/** Manually launched one-client ttyd; no daemon, PID adoption or autostart. */
export class TermuxTerminal {
  private child: ChildProcess | null = null;
  private started: Promise<{ running: boolean; url: string | null }> | null = null;
  private remoteProfileId: string | null = null;
  private ready = false;
  private stopping: Promise<{ running: boolean; url: null }> | null = null;

  private readonly plan: TerminalPlan;
  private directory: Stats | null = null;
  private socketIdentity: Stats | null = null;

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

  private verifyDirectory(): void {
    const current = socketStat(dirname(this.plan.socketPath));
    if (
      !current ||
      !this.directory ||
      !sameIdentity(current, this.directory) ||
      !current.isDirectory() ||
      (current.mode & 0o777) !== 0o700
    )
      throw new Error('Terminal private directory identity unverified');
  }

  private prepareDirectory(): void {
    const directory = dirname(this.plan.socketPath);
    // Exclusive creation: never remove or adopt an unknown directory or socket.
    mkdirSync(directory, { mode: 0o700 });
    this.directory = lstatSync(directory);
    if (this.directory.uid !== process.getuid?.())
      throw new Error('Terminal directory owner unverified');
    this.verifyDirectory();
  }

  private privateSocket(): boolean {
    this.verifyDirectory();
    const current = socketStat(this.plan.socketPath);
    if (!current) return false;
    if (!current.isSocket() || current.uid !== process.getuid?.())
      throw new Error('Terminal socket owner or type unverified');
    if (this.socketIdentity && !sameIdentity(current, this.socketIdentity))
      throw new Error('Terminal socket identity changed');
    // ttyd may create 0660 regardless of umask; the exclusive 0700 parent
    // protects it before normalization. Same-UID applications are trusted.
    if (!this.socketIdentity) {
      this.socketIdentity = current;
      chmodSync(this.plan.socketPath, 0o600);
    }
    const after = lstatSync(this.plan.socketPath);
    if (!sameIdentity(current, after) || (after.mode & 0o777) !== 0o600)
      throw new Error('Terminal private socket permission unverified');
    return true;
  }

  private async probeSocket(): Promise<boolean> {
    return this.privateSocket() && (await socketOpen(this.plan.socketPath));
  }

  private cleanupDirectory(): void {
    if (!this.directory) return;
    this.verifyDirectory();
    const socket = socketStat(this.plan.socketPath);
    if (socket) {
      if (
        !socket.isSocket() ||
        socket.uid !== process.getuid?.() ||
        (this.socketIdentity && !sameIdentity(socket, this.socketIdentity))
      )
        throw new Error('Terminal cleanup ownership unconfirmed');
      unlinkSync(this.plan.socketPath);
    }
    rmdirSync(dirname(this.plan.socketPath));
    this.directory = null;
    this.socketIdentity = null;
  }

  /** Recheck private socket reachability on demand; never adopt another listener. */
  async observeStatus(): Promise<{ running: boolean; url: string | null }> {
    const child = this.child;
    const before = this.status();
    if (!before.url) return before;
    const open = await this.probeSocket().catch(() => false);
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
    // Reap a previous once-only session before creating a new exclusive directory.
    if (this.child || this.directory) await this.stopOnce();
    this.prepareDirectory();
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
    if (!ready) {
      this.cleanupDirectory();
      throw new Error('ttyd executable is missing or could not start');
    }
    this.child = child;
    child.once('exit', () => {
      if (this.child !== child || this.started || this.stopping) return;
      // Automatic --once exit: clean only the recorded owned socket/directory.
      // On ambiguity retain ownership for a deliberate later Stop/reopen.
      try {
        this.cleanupDirectory();
        this.child = null;
        this.ready = false;
        this.remoteProfileId = null;
      } catch {
        this.ready = false;
      }
    });
    try {
      for (let count = 0; count < 22; count++) {
        if (child.exitCode !== null || child.signalCode !== null) break;
        if ((await this.probeSocket()) && this.childAlive()) {
          this.ready = true;
          return this.status();
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      throw new Error('ttyd failed to bind its private socket');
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
        if (child.exitCode !== null || child.signalCode !== null) {
          this.cleanupDirectory();
          this.child = null;
          this.ready = false;
          this.remoteProfileId = null;
          return { running: false, url: null };
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('Terminal stop unconfirmed; refresh before retrying');
    }
    this.cleanupDirectory();
    this.remoteProfileId = null;
    return { running: false, url: null };
  }
}

/** Real fresh-install qualification: disposable, non-writable private-socket ttyd,
 * fixed inert child, HTTP and WebSocket handshakes, then verified stop.
 * Never starts the owner's shell, touches the production socket or adopts a listener.
 */
export async function verifyTerminalRuntime(): Promise<void> {
  const scratch = mkdtempSync(join(PREFIX, 'tmp', 'ph-tp-'));
  const socketPath = join(scratch, 'owned', 't.sock');
  const terminal = new TermuxTerminal({
    ...terminalLaunchPlan(),
    socketPath,
    args: [
      '--interface',
      socketPath,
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
    await new Promise<void>((resolve, reject) => {
      const probe = request({
        socketPath,
        path: BASE + '/',
        agent: false,
        signal: AbortSignal.timeout(5000),
      });
      probe.once('error', reject);
      probe.once('response', (response) => {
        if (
          response.statusCode !== 200 ||
          !response.headers['content-type']?.includes('text/html')
        ) {
          response.destroy();
          reject(new Error('Terminal probe HTTP failed'));
          return;
        }
        response.once('error', reject);
        response.once('aborted', () => reject(new Error('Terminal probe HTTP interrupted')));
        response.once('end', resolve);
        response.resume();
      });
      probe.end();
    });
    const key = randomBytes(16).toString('base64');
    const accept = createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');
    await new Promise<void>((resolve, reject) => {
      const probe = request({
        socketPath,
        path: BASE + '/ws',
        agent: false,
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
    await cleanupTerminalProbe(terminal, socketPath, scratch);
  }
}

async function cleanupTerminalProbe(
  terminal: TermuxTerminal,
  socketPath: string,
  scratch: string,
): Promise<void> {
  const stopped = await terminal.stop();
  if (stopped.running || (await socketOpen(socketPath)))
    throw new Error('Terminal probe cleanup unconfirmed');
  rmdirSync(scratch);
}
