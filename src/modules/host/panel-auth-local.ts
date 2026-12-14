import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { validPanelPassword } from './panel-account.ts';
import { PanelAuth } from './panel-auth.ts';

const HOME = '/data/data/com.termux/files/home';
const LIVE = HOME + '/Projects/PocketHost-Standalone';
const PREFIX = '/data/data/com.termux/files/usr';

export function verifyPanelAccountDirectory(home: string): string {
  const uid = process.getuid?.();
  if (uid === undefined) throw new Error('Unsupported account storage');
  for (const dir of [
    home,
    join(home, '.local'),
    join(home, '.local/state'),
    join(home, '.local/state/pockethost'),
  ]) {
    const stat = lstatSync(dir);
    if (!stat.isDirectory() || stat.uid !== uid || (stat.mode & 0o022) !== 0)
      throw new Error('Account storage is unverified');
  }
  return join(home, '.local/state/pockethost/panel-auth');
}

export function productionPanelAccountDirectory() {
  if (process.platform !== 'android' || process.env.HOME !== HOME || homedir() !== HOME)
    throw new Error('Local Termux account storage required');
  return verifyPanelAccountDirectory(HOME);
}

type ConsoleParent = { parent: number; kind: 'app' | 'shell' | 'other' };

/** A positive native-console ancestry check, not a same-UID security sandbox.
 * Any unknown, remote, service or browser-terminal ancestry is refused. */
export function hasNativeConsoleAncestry(
  pid: number,
  readParent: (pid: number) => ConsoleParent,
): boolean {
  const seen = new Set<number>();
  try {
    for (let depth = 0; depth < 16; depth++) {
      if (!Number.isSafeInteger(pid) || pid <= 1 || seen.has(pid)) return false;
      seen.add(pid);
      const entry = readParent(pid);
      if (entry.kind === 'app') return true;
      if (entry.kind !== 'shell') return false;
      pid = entry.parent;
    }
  } catch {
    return false;
  }
  return false;
}

function readConsoleParent(pid: number): ConsoleParent {
  const proc = '/proc/' + pid;
  if (lstatSync(proc).uid !== process.getuid?.()) throw new Error('Unverified console process');
  const stat = readFileSync(proc + '/stat', 'utf8');
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  const parent = Number(fields[1]);
  const name = stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')'));
  if (name === 'com.termux') {
    const command = readFileSync(proc + '/cmdline')
      .toString('utf8')
      .split('\0')[0];
    return { parent, kind: command === 'com.termux' ? 'app' : 'other' };
  }
  const shells = ['bash', 'sh', 'dash', 'zsh', 'fish', 'login', 'termux-login'];
  const executable = readlinkSync(proc + '/exe');
  const kind = shells.some((shell) => executable === PREFIX + '/bin/' + shell) ? 'shell' : 'other';
  return { parent, kind };
}

type OwnerAction = 'setup' | 'recover';
type Ask = (label: string, secret: boolean) => Promise<string>;

/** A single explicit owner action, with no reset-over-HTTP route.
 * An invalid record is not silently discarded or treated as a fresh setup. */
export async function executeLocalPanelAccountAction(
  auth: PanelAuth,
  action: OwnerAction,
  ask: Ask,
  signal?: AbortSignal,
) {
  const expected = action === 'setup' ? 'unconfigured' : 'configured';
  if (auth.state() !== expected) throw new Error('Account state does not permit this operation');
  const username = await ask('Administrator username: ', false);
  const password = await ask('New password (12–128 UTF-8 bytes): ', true);
  const confirm = await ask('Repeat password: ', true);
  if (!validPanelPassword(password) || password !== confirm)
    throw new Error('Invalid or mismatched password');
  signal?.throwIfAborted();
  if (auth.state() !== expected) throw new Error('Account state changed');
  if (action === 'setup') await auth.initializeLocal(username, password);
  else await auth.recoverLocal(username, password);
}

async function main() {
  const action = process.argv[2];
  if (
    process.argv.length !== 3 ||
    (action !== 'setup' &&
      action !== 'recover' &&
      action !== 'check' &&
      action !== 'login-off' &&
      action !== 'login-on') ||
    process.stdin.isTTY !== true ||
    process.stderr.isTTY !== true ||
    process.env.SSH_CONNECTION !== undefined ||
    process.env.SSH_CLIENT !== undefined ||
    process.env.SSH_TTY !== undefined ||
    fileURLToPath(import.meta.url) !== LIVE + '/src/modules/host/panel-auth-local.ts' ||
    !hasNativeConsoleAncestry(process.ppid, readConsoleParent)
  ) {
    throw new Error('Run account operations interactively in the deployed local Termux console');
  }
  const auth = new PanelAuth(productionPanelAccountDirectory());
  if (action === 'check') {
    process.stderr.write('Local console verified. Account state: ' + auth.state() + '\n');
    return;
  }
  if (action === 'login-on' || action === 'login-off') {
    const required = action === 'login-on';
    if (!auth.setLoginRequiredLocal(required))
      throw new Error('Login setting refused');
    process.stderr.write(
      required
        ? 'Panel login enabled.\n'
        : 'Panel login disabled on trusted private management origins.\n',
    );
    return;
  }
  let secret = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!secret) process.stderr.write(chunk, encoding);
      callback();
    },
  });
  const reader = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  const abort = new AbortController();
  const cancel = () => abort.abort();
  reader.on('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    await executeLocalPanelAccountAction(
      auth,
      action,
      async (label, hidden) => {
        secret = hidden;
        process.stderr.write(label);
        try {
          return await reader.question('', { signal: abort.signal });
        } finally {
          if (hidden) process.stderr.write('\n');
          secret = false;
        }
      },
      abort.signal,
    );
    process.stderr.write('Account updated. Sign in again.\n');
  } finally {
    reader.close();
    process.removeListener('SIGTERM', cancel);
    output.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    process.stderr.write(
      'Account operation refused or unconfirmed. Use the local recovery runbook.\n',
    );
    process.exitCode = 1;
  });
}
