import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { hasPanelOwnerSession } from './panel-auth-http.ts';
import {
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  rmSync,
  renameSync,
  writeFileSync,
  type Stats,
} from 'node:fs';

export type HostingAccessMode = 'protected' | 'trusted-lan';
export type HostingModeSelection = HostingAccessMode | 'invalid';
const HOME = '/data/data/com.termux/files/home';
const STATE = HOME + '/.local/state/pockethost';
const MARKER = STATE + '/node-access-mode';

/** One hosting policy for Node and Python. Existing environment/header names
 * remain the wire compatibility contract; neither runtime owns the policy. */
export function hostingOwnerAccess(mode: string | undefined, secret: string) {
  const configured = /^[A-Za-z0-9_-]{32,128}$/.test(secret);
  const trusted = mode === 'trusted-lan';
  const validMode = trusted || mode === undefined || mode === 'protected';
  return {
    mode: (trusted ? 'trusted-lan' : 'protected') as HostingAccessMode,
    configured,
    authorized(submitted: unknown, request?: IncomingMessage): boolean {
      if (!validMode) return false;
      if (trusted || (request && hasPanelOwnerSession(request))) return true;
      return (
        configured &&
        typeof submitted === 'string' &&
        /^[A-Za-z0-9_-]{32,128}$/.test(submitted) &&
        submitted.length === secret.length &&
        timingSafeEqual(Buffer.from(submitted, 'ascii'), Buffer.from(secret, 'ascii'))
      );
    },
  };
}

export function isHostingAccessMode(value: unknown): value is HostingAccessMode {
  return value === 'protected' || value === 'trusted-lan';
}

function selectedMode(): HostingModeSelection {
  if (process.platform !== 'android' || process.env.HOME !== HOME) return 'protected';
  try {
    const s = lstatSync(MARKER);
    if (
      !s.isFile() ||
      s.uid !== process.getuid?.() ||
      s.nlink !== 1 ||
      (s.mode & 0o777) !== 0o600 ||
      s.size > 32
    )
      return 'invalid';
    const value = readFileSync(MARKER, 'utf8').replace(/\n+$/, '');
    return isHostingAccessMode(value) ? value : 'invalid';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'protected' : 'invalid';
  }
}

export function hostingSecurityStatus(
  submitted: unknown,
  localControl: boolean,
  env: NodeJS.ProcessEnv = process.env,
  selected: HostingModeSelection = selectedMode(),
  request?: IncomingMessage,
) {
  const mode = env.POCKETHOST_NODE_ACCESS_MODE;
  const access = hostingOwnerAccess(mode, env.POCKETHOST_NODE_OWNER_TOKEN ?? '');
  const valid = mode === undefined || isHostingAccessMode(mode);
  return {
    mode: access.mode,
    selectedMode: selected,
    policyValid: valid && selected !== 'invalid',
    configured: access.configured,
    authorized: access.authorized(submitted, request),
    nodeEnabled:
      env.POCKETHOST_ENABLE_OWNED_SITE_DEV === '1' &&
      env.POCKETHOST_ENABLE_NODE_HOSTING_DEV === '1',
    pythonEnabled:
      env.POCKETHOST_ENABLE_OWNED_SITE_DEV === '1' && Boolean(env.POCKETHOST_PYTHON_CONTAINER),
    localControl,
    restartRequired: selected !== 'invalid' && selected !== access.mode,
  };
}

/** First write on Android must not use hardlinks (SELinux denies them).
 * Exclusive create never replaces an existing record, including symlinks.
 * An interrupted/partial first write is invalid and fails closed at startup. */
export function writeHostingPolicyExclusive(path: string, mode: HostingAccessMode) {
  const fd = openSync(path, 'wx', 0o600);
  try {
    writeFileSync(fd, mode + '\n');
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function syncDirectory(directory: string) {
  const fd = openSync(directory, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Explicit on-device operator selection. The HTTP adapter rejects LAN proxy
 * requests before this function. Do not start/stop services or alter credentials. */
export function selectHostingAccessMode(expected: unknown, next: unknown) {
  const uid = process.getuid?.();
  if (
    !isHostingAccessMode(expected) ||
    !isHostingAccessMode(next) ||
    process.platform !== 'android' ||
    process.env.HOME !== HOME ||
    !uid
  )
    throw new Error('Local host policy selection required');
  for (const dir of [HOME, HOME + '/.local', HOME + '/.local/state', STATE]) {
    const s = lstatSync(dir);
    if (!s.isDirectory() || s.uid !== uid || (s.mode & 0o022) !== 0)
      throw new Error('Hosting security state is unverified');
  }
  if (selectedMode() !== expected) throw new Error('Hosting policy changed; refresh');
  if (expected === next) return hostingSecurityStatus(undefined, true);
  if (
    next === 'protected' &&
    !hostingOwnerAccess(
      process.env.POCKETHOST_NODE_ACCESS_MODE,
      process.env.POCKETHOST_NODE_OWNER_TOKEN ?? '',
    ).configured
  )
    throw new Error('Configure an owner token before selecting protected mode');
  // Never follow an existing symlink or replace an unverified policy record.
  let previous: Stats | null = null;
  try {
    previous = lstatSync(MARKER);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (previous) {
    const temp = MARKER + '.pending-' + randomBytes(12).toString('hex');
    writeHostingPolicyExclusive(temp, next);
    try {
      if (selectedMode() !== expected) throw new Error('Hosting policy changed during selection');
      const now = lstatSync(MARKER);
      if (
        now.ino !== previous.ino ||
        now.dev !== previous.dev ||
        now.mtimeMs !== previous.mtimeMs ||
        now.size !== previous.size
      )
        throw new Error('Hosting policy changed during selection');
      renameSync(temp, MARKER);
    } finally {
      rmSync(temp, { force: true });
    }
  } else {
    if (selectedMode() !== expected) throw new Error('Hosting policy changed during selection');
    writeHostingPolicyExclusive(MARKER, next);
  }
  syncDirectory(STATE);
  if (selectedMode() !== next) throw new Error('Hosting policy selection unconfirmed');
  return hostingSecurityStatus(undefined, true);
}
