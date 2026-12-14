import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { validPanelPassword } from './panel-account.ts';
import { PanelAuth } from './panel-auth.ts';

const HOME = '/data/data/com.termux/files/home';
const LIVE = HOME + '/Projects/PocketHost-Standalone';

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

type OwnerAction = 'setup' | 'recover';
type Ask = (label: string, secret: boolean) => Promise<string>;

/** A single explicit owner action, with no reset-over-HTTP route.
 * An invalid record is not silently discarded or treated as a fresh setup. */
export async function executeLocalPanelAccountAction(
  auth: PanelAuth,
  action: OwnerAction,
  ask: Ask,
) {
  const expected = action === 'setup' ? 'unconfigured' : 'configured';
  if (auth.state() !== expected) throw new Error('Account state does not permit this operation');
  const username = await ask('Administrator username: ', false);
  const password = await ask('New password (12–128 UTF-8 bytes): ', true);
  const confirm = await ask('Repeat password: ', true);
  if (!validPanelPassword(password) || password !== confirm)
    throw new Error('Invalid or mismatched password');
  if (auth.state() !== expected) throw new Error('Account state changed');
  if (action === 'setup') await auth.initializeLocal(username, password);
  else await auth.recoverLocal(username, password);
}

async function main() {
  const action = process.argv[2];
  if (
    process.argv.length !== 3 ||
    (action !== 'setup' && action !== 'recover') ||
    process.stdin.isTTY !== true ||
    process.stderr.isTTY !== true ||
    process.env.SSH_CONNECTION !== undefined ||
    process.env.SSH_CLIENT !== undefined ||
    process.env.SSH_TTY !== undefined ||
    fileURLToPath(import.meta.url) !== LIVE + '/src/modules/host/panel-auth-local.ts'
  ) {
    throw new Error('Run setup or recover interactively in the deployed local Termux console');
  }
  const auth = new PanelAuth(productionPanelAccountDirectory());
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
    await executeLocalPanelAccountAction(auth, action, async (label, hidden) => {
      secret = hidden;
      process.stderr.write(label);
      try {
        return await reader.question('', { signal: abort.signal });
      } finally {
        if (hidden) process.stderr.write('\n');
        secret = false;
      }
    });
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
