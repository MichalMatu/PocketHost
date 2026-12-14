import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
type Operation = 'save' | 'start' | 'stop' | 'restart' | 'enable' | 'disable';
const privateAddress = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

export function parseSshSettings(raw: unknown, addresses: readonly string[]): Settings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid SSH settings');
  const v = raw as Record<string, unknown>;
  if (Object.keys(v).sort().join(',') !== 'address,port' ||
      typeof v.address !== 'string' || !privateAddress.test(v.address) ||
      !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(v.address) ||
      v.address.split('.').some(part => Number(part) > 255) ||
      !addresses.includes(v.address) || typeof v.port !== 'number' ||
      !Number.isInteger(v.port) || v.port < 1024 || v.port > 65535)
    throw Error('Select a current private LAN address and valid port');
  return { address: v.address, port: v.port };
}
function safePrivateFile(file: string): boolean {
  try {
    const s = lstatSync(file);
    return s.isFile() && !s.isSymbolicLink() && s.uid === process.getuid?.() &&
      s.nlink === 1 && (s.mode & 0o077) === 0 && s.size > 0;
  } catch { return false; }
}
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
function configPath(value: string) {
  if (!/^\/[A-Za-z0-9._/-]+$/.test(value)) throw Error('Invalid fixed SSH path');
  return value;
}
export function sshServerConfig(settings: Settings, keyFile: string, hostKey: string, pidFile: string): string {
  return [
    'Port ' + settings.port, 'ListenAddress ' + settings.address,
    'HostKey ' + configPath(hostKey), 'PidFile ' + configPath(pidFile),
    'AuthorizedKeysFile ' + configPath(keyFile),
    'PubkeyAuthentication yes', 'PasswordAuthentication no',
    'KbdInteractiveAuthentication no', 'PermitEmptyPasswords no',
    'AuthenticationMethods publickey', 'PermitRootLogin no',
    'StrictModes yes', 'Subsystem sftp internal-sftp',
  ].join('\n') + '\n';
}
async function listener(settings: Settings): Promise<'open' | 'closed' | 'unverified'> {
  return new Promise(resolve => {
    const socket = createConnection({ host: settings.address, port: settings.port });
    const finish = (state: 'open' | 'closed' | 'unverified') => {
      socket.destroy(); resolve(state);
    };
    socket.once('connect', () => finish('open'));
    socket.once('error', (error: NodeJS.ErrnoException) =>
      finish(error.code === 'ECONNREFUSED' ? 'closed' : 'unverified'));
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
  private readonly hostKey = path.join(PREFIX, 'etc/ssh/ssh_host_ed25519_key');
  private readonly binary = path.join(PREFIX, 'bin/sshd');
  private readonly run = '#!' + PREFIX + '/bin/sh\nexec ' +
    quote(PREFIX + '/bin/env') + ' -i PATH=' + quote(PREFIX + '/bin') +
    ' HOME=' + quote(this.home) + ' TMPDIR=' + quote(PREFIX + '/tmp') + ' ' +
    quote(this.binary) + ' -D -e -f ' + quote(this.config) + '\n';
  private readonly admin: TermuxServiceAdmin;
  constructor(admin = new TermuxServiceAdmin()) {
    this.admin = admin;
  }

  private addresses() { return [...new Set(availableLanInterfaces().map(v => v.address))]; }
  private installed() { try { accessSync(this.binary, 1); return true; } catch { return false; } }
  private keysAvailable() {
    try {
      checkedDirectory(path.dirname(this.keyFile));
      return (lstatSync(path.dirname(this.keyFile)).mode & 0o022) === 0 && safePrivateFile(this.keyFile);
    } catch { return false; }
  }
  private text(settings: Settings) {
    return sshServerConfig(settings, this.keyFile, this.hostKey, path.join(this.folder, 'sshd.pid'));
  }
  private verify(): Settings {
    for (const dir of [this.root, this.folder]) checkedDirectory(dir);
    if ((lstatSync(this.folder).mode & 0o022) !== 0 ||
        privateText(path.join(this.folder, 'owner')) !== OWNER ||
        privateText(path.join(this.folder, 'run')) !== this.run ||
        !this.admin.isRegistered(NAME)) throw Error('SSH ownership unverified');
    const config = privateText(this.config);
    const address = /^ListenAddress ([\d.]+)$/m.exec(config)?.[1];
    const port = /^Port (\d+)$/m.exec(config)?.[1];
    if (!address || !port) throw Error('Invalid SSH configuration');
    const settings = parseSshSettings({ address, port: Number(port) }, [address]);
    if (config !== this.text(settings)) throw Error('SSH configuration changed externally');
    return settings;
  }
  private state(): State {
    const state = readRunitState(this.root, NAME);
    if (state === 'stopped') return state;
    return observeRunitProcess(this.root, NAME, state).status === 'observed' ? 'running' : 'unverified';
  }
  private autostart() {
    return readRunitAutostart(this.root, NAME, true, () => this.folder);
  }
  private validate(file: string) {
    const result = spawnSync(this.binary, ['-t', '-f', file], {
      encoding: 'utf8', timeout: 5000, maxBuffer: 4096, stdio: 'ignore',
    });
    if (result.error || result.status !== 0) throw Error('OpenSSH configuration validation failed');
  }
  async inspect() {
    const addresses = this.addresses();
    const base = {
      version: 1 as const, addresses, installed: this.installed(), keysAvailable: this.keysAvailable(),
      hostKeyAvailable: safePrivateFile(this.hostKey), username: os.userInfo().username,
      system: readRunitState(this.root, 'sshd'),
    };
    const empty = { address: null, port: 8022, autostart: null, listener: 'unverified' as const };
    try {
      if (absent(this.folder)) return { ...base, ...empty, state: 'not-configured' as const };
      const settings = this.verify();
      const state = this.state();
      const autostart = this.autostart();
      return { ...base, ...settings, state, autostart,
        listener: (state === 'running' || state === 'stopped') && addresses.includes(settings.address) ?
          await listener(settings) : 'unverified' as const };
    } catch { return { ...base, ...empty, state: 'unverified' as const }; }
  }
  private async waitForState(expected: 'running' | 'stopped') {
    for (let attempt = 0; attempt < 8; attempt++) {
      const current = await this.inspect();
      if (current.state === expected && (expected === 'stopped' || current.listener === 'open'))
        return current;
      if (attempt < 7) await delay(350);
    }
    throw Error('SSH operation state unconfirmed');
  }
  async apply(operation: Operation, input?: unknown) {
    if (operation === 'save') {
      const settings = parseSshSettings(input, this.addresses());
      if (!this.installed() || !safePrivateFile(this.hostKey)) throw Error('OpenSSH host key unavailable');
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
        this.verify();
        if (this.state() !== 'stopped' || this.autostart() !== false)
          throw Error('Stop SSH and disable autostart before changing configuration');
        const temp = path.join(this.folder, '.config-' + randomUUID());
        writeFileSync(temp, this.text(settings), { flag: 'wx', mode: 0o600 });
        try { this.validate(temp); this.verify(); atomic(this.folder, 'sshd_config', this.text(settings)); }
        finally { unlinkSync(temp); }
      }
      this.verify();
      return this.waitForState('stopped');
    }
    const settings = this.verify();
    const state = this.state();
    if (state === 'unverified') throw Error('SSH state unverified');
    if (operation === 'start' || operation === 'restart' || operation === 'enable') {
      parseSshSettings(settings, this.addresses());
      if (!this.keysAvailable() || !safePrivateFile(this.hostKey)) throw Error('SSH keys unavailable');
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
