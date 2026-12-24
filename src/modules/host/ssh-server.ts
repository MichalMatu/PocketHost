import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { accessSync, lstatSync, mkdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import { absent, atomic, checkedDirectory, privateText } from './node-runit-storage.ts';
import { digest } from './node-runit-probes.ts';
import { observeRunitProcess, readRunitAutostart, readRunitState } from './termux-runit-process.ts';
import { availableLanInterfaces } from './lan-control.mjs';
import { PREFIX } from './termux-worker-scripts.ts';

const NAME = 'pockethost-ssh';
const OWNER = 'PocketHost SSH v1\n';
type Settings = { address: string; port: number };
type State = 'not-configured' | 'stopped' | 'running' | 'unverified';
type KeyMode = 'shared' | 'managed';
type Operation =
  | 'save'
  | 'start'
  | 'stop'
  | 'restart'
  | 'enable'
  | 'disable'
  | 'key-add'
  | 'key-remove'
  | 'key-mode';
const KEY_LIMIT = 20;
const KEY_FILE = 'pockethost_authorized_keys';
type PublicKey = { line: string; fingerprint: string; label: string; type: 'ssh-ed25519' };
/** Single plain OpenSSH Ed25519 public key, no options, private keys or multiple lines. */
export function parseSshPublicKey(raw: unknown): PublicKey {
  if (
    typeof raw !== 'string' ||
    raw.length > 500 ||
    Array.from(raw).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    throw Error('Invalid SSH public key');
  const match = /^ssh-ed25519 +([A-Za-z0-9+/]{68})(?: +([^\s].{0,79}))?$/.exec(raw.trim());
  if (!match || !match[1]) throw Error('Invalid SSH public key');
  const blob = Buffer.from(match[1], 'base64');
  if (
    blob.length !== 51 ||
    blob.toString('base64') !== match[1] ||
    blob.readUInt32BE(0) !== 11 ||
    blob.subarray(4, 15).toString('ascii') !== 'ssh-ed25519' ||
    blob.readUInt32BE(15) !== 32
  )
    throw Error('Invalid SSH public key');
  const label = match[2] ?? '';
  return {
    type: 'ssh-ed25519',
    line: 'ssh-ed25519 ' + match[1] + (label ? ' ' + label : ''),
    fingerprint: 'SHA256:' + createHash('sha256').update(blob).digest('base64').replace(/=+$/, ''),
    label,
  };
}
export const sshKeyFingerprint = /^SHA256:[A-Za-z0-9+/]{43}$/;
type KeyPresence = 'present' | 'missing' | 'unverified';

export function observePlainAuthorizedKey(content: string, fingerprint: string): KeyPresence {
  if (!sshKeyFingerprint.test(fingerprint)) throw Error('Invalid SSH key fingerprint');
  let uncertain = false;
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    try {
      if (parseSshPublicKey(line).fingerprint === fingerprint) return 'present';
    } catch {
      // OpenSSH also accepts options and other formats. Do not claim absence.
      uncertain = true;
    }
  }
  return uncertain ? 'unverified' : 'missing';
}

export function editSshPublicKeys(
  keys: PublicKey[],
  operation: 'key-add' | 'key-remove',
  input: unknown,
  mode: KeyMode,
): PublicKey[] {
  if (operation === 'key-add') {
    const next = parseSshPublicKey(input);
    if (keys.some((key) => key.fingerprint === next.fingerprint))
      throw Error('SSH key already exists');
    if (keys.length >= KEY_LIMIT) throw Error('SSH key capacity reached');
    return [...keys, next];
  }
  if (typeof input !== 'string' || !keys.some((key) => key.fingerprint === input))
    throw Error('SSH key not found');
  if (mode === 'managed' && keys.length === 1) throw Error('Cannot remove the last active SSH key');
  return keys.filter((key) => key.fingerprint !== input);
}
const privateAddress = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

export function parseSshSettings(raw: unknown, addresses: readonly string[]): Settings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid SSH settings');
  const v = raw as Record<string, unknown>;
  if (
    Object.keys(v).sort().join(',') !== 'address,port' ||
    typeof v.address !== 'string' ||
    !privateAddress.test(v.address) ||
    !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(v.address) ||
    v.address.split('.').some((part) => Number(part) > 255) ||
    !addresses.includes(v.address) ||
    typeof v.port !== 'number' ||
    !Number.isInteger(v.port) ||
    v.port < 1024 ||
    v.port > 65535
  )
    throw Error('Select a current private LAN address and valid port');
  return { address: v.address, port: v.port };
}
function safePrivateFile(file: string): boolean {
  try {
    const s = lstatSync(file);
    return (
      s.isFile() &&
      !s.isSymbolicLink() &&
      s.uid === process.getuid?.() &&
      s.nlink === 1 &&
      (s.mode & 0o077) === 0 &&
      s.size > 0
    );
  } catch {
    return false;
  }
}
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
function configPath(value: string) {
  if (!/^\/[A-Za-z0-9._/-]+$/.test(value)) throw Error('Invalid fixed SSH path');
  return value;
}
export function sshServerConfig(
  settings: Settings,
  keyFile: string,
  hostKey: string,
  pidFile: string,
): string {
  return (
    [
      'Port ' + settings.port,
      'ListenAddress ' + settings.address,
      'HostKey ' + configPath(hostKey),
      'PidFile ' + configPath(pidFile),
      'AuthorizedKeysFile ' + configPath(keyFile),
      'PubkeyAuthentication yes',
      'PasswordAuthentication no',
      'KbdInteractiveAuthentication no',
      'PermitEmptyPasswords no',
      'AuthenticationMethods publickey',
      'PermitRootLogin no',
      'StrictModes yes',
      'Subsystem sftp internal-sftp',
    ].join('\n') + '\n'
  );
}
async function listener(settings: Settings): Promise<'open' | 'closed' | 'unverified'> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: settings.address, port: settings.port });
    const finish = (state: 'open' | 'closed' | 'unverified') => {
      socket.destroy();
      resolve(state);
    };
    socket.once('connect', () => finish('open'));
    socket.once('error', (error: NodeJS.ErrnoException) =>
      finish(error.code === 'ECONNREFUSED' ? 'closed' : 'unverified'),
    );
    socket.setTimeout(800, () => finish('unverified'));
  });
}

/** Dedicated, owner-created runit unit. Never adopts package or legacy SSH. */
export class SshServerHost {
  private readonly root = path.join(PREFIX, 'var/service');
  private readonly folder = path.join(this.root, NAME);
  private readonly config = path.join(this.folder, 'sshd_config');
  private readonly home = os.homedir();
  private readonly keyFile = path.join(this.home, '.ssh/authorized_keys');
  private readonly managedKeyFile = path.join(this.folder, KEY_FILE);
  private readonly hostKey = path.join(PREFIX, 'etc/ssh/ssh_host_ed25519_key');
  private readonly binary = path.join(PREFIX, 'bin/sshd');
  private readonly run =
    '#!' +
    PREFIX +
    '/bin/sh\nexec ' +
    quote(PREFIX + '/bin/env') +
    ' -i PATH=' +
    quote(PREFIX + '/bin') +
    ' HOME=' +
    quote(this.home) +
    ' TMPDIR=' +
    quote(PREFIX + '/tmp') +
    ' ' +
    quote(this.binary) +
    ' -D -e -f ' +
    quote(this.config) +
    '\n';
  private readonly admin: TermuxServiceAdmin;
  constructor(admin = new TermuxServiceAdmin()) {
    this.admin = admin;
  }

  private addresses() {
    return [...new Set(availableLanInterfaces().map((v) => v.address))];
  }
  private installed() {
    try {
      accessSync(this.binary, 1);
      return true;
    } catch {
      return false;
    }
  }
  private sharedKeysAvailable() {
    try {
      checkedDirectory(path.dirname(this.keyFile));
      return (
        (lstatSync(path.dirname(this.keyFile)).mode & 0o022) === 0 && safePrivateFile(this.keyFile)
      );
    } catch {
      return false;
    }
  }
  private managedKeys(): PublicKey[] {
    if (absent(this.managedKeyFile)) return [];
    const content = privateText(this.managedKeyFile);
    const keys = content.split('\n').filter(Boolean).map(parseSshPublicKey);
    if (
      keys.length > KEY_LIMIT ||
      new Set(keys.map((key) => key.fingerprint)).size !== keys.length ||
      content !== keys.map((key) => key.line + '\n').join('')
    )
      throw Error('SSH key storage unverified');
    return keys;
  }
  observeActiveKey(fingerprint: string): { version: 1; keyMode: KeyMode; presence: KeyPresence } {
    if (!sshKeyFingerprint.test(fingerprint)) throw Error('Invalid SSH key fingerprint');
    const { keyMode } = this.verify();
    if (this.state() === 'unverified') throw Error('SSH ownership unverified');
    let presence: KeyPresence = 'unverified';
    try {
      if (keyMode === 'managed')
        presence = this.managedKeys().some((key) => key.fingerprint === fingerprint)
          ? 'present'
          : 'missing';
      else if (this.sharedKeysAvailable())
        presence = observePlainAuthorizedKey(privateText(this.keyFile), fingerprint);
    } catch {
      // Report unreadable/unsafe storage without returning any key or path.
    }
    if (this.verify().keyMode !== keyMode) throw Error('SSH key mode changed during observation');
    return { version: 1, keyMode, presence };
  }

  private keysAvailable(mode: KeyMode) {
    if (mode === 'shared') return this.sharedKeysAvailable();
    try {
      return this.managedKeys().length > 0;
    } catch {
      return false;
    }
  }
  private text(settings: Settings, mode: KeyMode = 'shared') {
    return sshServerConfig(
      settings,
      mode === 'shared' ? this.keyFile : this.managedKeyFile,
      this.hostKey,
      path.join(this.folder, 'sshd.pid'),
    );
  }
  private verify(): Settings & { keyMode: KeyMode } {
    for (const dir of [this.root, this.folder]) checkedDirectory(dir);
    if (
      (lstatSync(this.folder).mode & 0o022) !== 0 ||
      privateText(path.join(this.folder, 'owner')) !== OWNER ||
      privateText(path.join(this.folder, 'run')) !== this.run ||
      !this.admin.isRegistered(NAME)
    )
      throw Error('SSH ownership unverified');
    const config = privateText(this.config);
    const address = /^ListenAddress ([\d.]+)$/m.exec(config)?.[1];
    const port = /^Port (\d+)$/m.exec(config)?.[1];
    if (!address || !port) throw Error('Invalid SSH configuration');
    const settings = parseSshSettings({ address, port: Number(port) }, [address]);
    const keyMode =
      config === this.text(settings, 'shared')
        ? 'shared'
        : config === this.text(settings, 'managed')
          ? 'managed'
          : null;
    if (!keyMode) throw Error('SSH configuration changed externally');
    return { ...settings, keyMode };
  }
  private state(): State {
    const state = readRunitState(this.root, NAME);
    if (state === 'stopped') return state;
    return observeRunitProcess(this.root, NAME, state).status === 'observed'
      ? 'running'
      : 'unverified';
  }
  private autostart() {
    return readRunitAutostart(this.root, NAME, true, () => this.folder);
  }
  private validate(file: string) {
    const result = spawnSync(this.binary, ['-t', '-f', file], {
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: 4096,
      stdio: 'ignore',
    });
    if (result.error || result.status !== 0) throw Error('OpenSSH configuration validation failed');
  }
  async inspect() {
    const addresses = this.addresses();
    const base = {
      version: 1 as const,
      addresses,
      installed: this.installed(),
      keysAvailable: this.sharedKeysAvailable(),
      hostKeyAvailable: safePrivateFile(this.hostKey),
      username: os.userInfo().username,
      system: readRunitState(this.root, 'sshd'),
    };
    const empty = {
      address: null,
      port: 8022,
      autostart: null,
      listener: 'unverified' as const,
      keyMode: null,
      managedKeys: null,
    };
    try {
      if (absent(this.folder)) return { ...base, ...empty, state: 'not-configured' as const };
      const settings = this.verify();
      const state = this.state();
      const autostart = this.autostart();
      let managedKeys: Omit<PublicKey, 'line'>[] | null = null;
      try {
        managedKeys = this.managedKeys().map(({ fingerprint, label, type }) => ({
          fingerprint,
          label,
          type,
        }));
      } catch {
        /* only the managed store is unavailable */
      }
      return {
        ...base,
        ...settings,
        state,
        autostart,
        managedKeys,
        keysAvailable: this.keysAvailable(settings.keyMode),
        listener:
          (state === 'running' || state === 'stopped') && addresses.includes(settings.address)
            ? await listener(settings)
            : ('unverified' as const),
      };
    } catch {
      return { ...base, ...empty, state: 'unverified' as const };
    }
  }
  private async waitForState(expected: 'running' | 'stopped') {
    for (let attempt = 0; attempt < 8; attempt++) {
      const current = await this.inspect();
      if (current.state === expected && (expected === 'stopped' || current.listener === 'open'))
        return current;
      if (
        attempt === 7 &&
        expected === 'running' &&
        current.state === 'running' &&
        current.listener === 'closed'
      )
        throw Error('SSH listener did not open');
      if (attempt < 7) await delay(350);
    }
    throw Error('SSH operation state unconfirmed');
  }
  private replaceConfig(settings: Settings, mode: KeyMode) {
    const temp = path.join(this.folder, '.config-' + randomUUID());
    writeFileSync(temp, this.text(settings, mode), { flag: 'wx', mode: 0o600 });
    try {
      this.validate(temp);
      this.verify();
      atomic(this.folder, 'sshd_config', this.text(settings, mode));
    } finally {
      unlinkSync(temp);
    }
  }
  async apply(operation: Operation, input?: unknown) {
    if (operation === 'save') {
      const settings = parseSshSettings(input, this.addresses());
      if (!this.installed() || !safePrivateFile(this.hostKey))
        throw Error('OpenSSH host key unavailable');
      checkedDirectory(this.root);
      if (absent(this.folder)) {
        const stage = path.join(this.root, '.pockethost-ssh-' + randomUUID());
        mkdirSync(stage, { mode: 0o700 });
        writeFileSync(path.join(stage, 'owner'), OWNER, { flag: 'wx', mode: 0o600 });
        writeFileSync(path.join(stage, 'down'), '', { flag: 'wx', mode: 0o600 });
        writeFileSync(path.join(stage, 'run'), this.run, { flag: 'wx', mode: 0o700 });
        const file = path.join(stage, 'sshd_config');
        writeFileSync(file, this.text(settings), { flag: 'wx', mode: 0o600 });
        this.validate(file);
        if (!absent(this.folder)) throw Error('SSH service name already exists');
        renameSync(stage, this.folder);
        this.admin.registerProvisioned(NAME, { target: this.folder, runSha256: digest(this.run) });
      } else {
        const previous = this.verify();
        if (this.state() !== 'stopped' || this.autostart() !== false)
          throw Error('Stop SSH and disable autostart before changing configuration');
        this.replaceConfig(settings, previous.keyMode);
      }
      this.verify();
      return this.waitForState('stopped');
    }
    const settings = this.verify();
    const state = this.state();
    if (state === 'unverified') throw Error('SSH state unverified');
    if (operation === 'enable') {
      const current = await this.inspect();
      if (
        current.state !== 'running' ||
        current.listener !== 'open' ||
        current.address !== settings.address ||
        current.port !== settings.port
      )
        throw Error('SSH listener did not open');
    }
    if (operation === 'key-add' || operation === 'key-remove') {
      const keys = editSshPublicKeys(this.managedKeys(), operation, input, settings.keyMode);
      this.verify();
      atomic(this.folder, KEY_FILE, keys.map((key) => key.line + '\n').join(''));
      return this.inspect();
    }
    if (operation === 'key-mode') {
      if (input !== 'shared' && input !== 'managed') throw Error('Invalid SSH key mode');
      if (state !== 'stopped' || this.autostart() !== false)
        throw Error('Stop SSH and disable autostart before changing configuration');
      if (!this.keysAvailable(input)) throw Error('SSH keys unavailable');
      this.replaceConfig(settings, input);
      return this.waitForState('stopped');
    }
    if (operation === 'start' || operation === 'restart' || operation === 'enable') {
      parseSshSettings({ address: settings.address, port: settings.port }, this.addresses());
      if (!this.keysAvailable(settings.keyMode) || !safePrivateFile(this.hostKey))
        throw Error('SSH keys unavailable');
      this.validate(this.config);
      if (operation === 'start') {
        if (state !== 'stopped') throw Error('SSH is not stopped');
        const availability = await listener(settings);
        if (availability === 'open') throw Error('SSH port already in use');
        if (availability !== 'closed') throw Error('SSH port availability unverified');
      }
      if ((operation === 'restart' || operation === 'enable') && state !== 'running')
        throw Error('SSH is not running');
    }
    await this.admin.apply(operation, NAME);
    this.verify();
    if (operation === 'start' || operation === 'restart') return this.waitForState('running');
    if (operation === 'stop') return this.waitForState('stopped');
    const next = await this.inspect();
    if (next.autostart !== (operation === 'enable')) throw Error('SSH autostart unconfirmed');
    return next;
  }
}
