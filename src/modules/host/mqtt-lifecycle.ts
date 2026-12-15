import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const PREFIX = '/data/data/com.termux/files/usr';
// Exact reviewed A8 package scripts; retain the earlier accepted package version.
export const MQTT_PACKAGE_RUN_SHAS = [
  'e27da836e544ccbe43b7da2136ee14eb9e7aa79b867aa0959fd61e8cd8e1b766',
  // Mosquitto 2.1.4-1, package checksum corroborated, 15 Dec 2026:
  // private host receipt 494e41693bbc0203ad734537e16411b8354ea792.
  '6876e06d9f5795cae3b41dfc90826c5c58ce3f02a0d599fffd2a4bf8639aa444',
] as const;
const actions = ['start', 'stop', 'restart', 'enable', 'disable'] as const;
type Action = (typeof actions)[number];
type State = 'running' | 'stopped' | 'unknown';
type Observation = { verified: boolean; state: State; autostart: boolean | null };
type ReadCommand = (binary: string, args: string[]) => string;
type WriteCommand = (binary: string, args: string[], serviceRoot: string) => Promise<void>;
const execute = promisify(execFile);

const read: ReadCommand = (binary, args) => {
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 1500, maxBuffer: 4096 });
  if (result.error || result.status !== 0) throw Error('MQTT observation unavailable');
  return result.stdout.trim();
};
const write: WriteCommand = async (binary, args, serviceRoot) => {
  await execute(binary, args, {
    timeout: 18000,
    maxBuffer: 12000,
    env: { ...process.env, SVDIR: serviceRoot },
  });
};

/** Dedicated package service authority; never registers or adopts general runit units. */
export class MqttLifecycle {
  private readonly prefix: string;
  private readonly expectedRunShas: readonly string[];
  private readonly readCommand: ReadCommand;
  private readonly writeCommand: WriteCommand;
  private readonly procRoot: string;

  constructor(
    prefix = PREFIX,
    expectedRunSha: string | readonly string[] = MQTT_PACKAGE_RUN_SHAS,
    readCommand: ReadCommand = read,
    writeCommand: WriteCommand = write,
    procRoot = '/proc',
  ) {
    this.prefix = prefix;
    this.expectedRunShas = typeof expectedRunSha === 'string' ? [expectedRunSha] : [...expectedRunSha];
    this.readCommand = readCommand;
    this.writeCommand = writeCommand;
    this.procRoot = procRoot;
  }

  private get root() {
    return path.join(this.prefix, 'var/service');
  }

  private get unit() {
    return path.join(this.root, 'mosquitto');
  }

  private get binary() {
    return path.join(this.prefix, 'bin/mosquitto');
  }

  private owned(file: string, directory: boolean) {
    const stat = lstatSync(file);
    if (
      stat.uid !== process.getuid?.() ||
      (directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)
    )
      throw Error('MQTT identity unverified');
    return stat;
  }

  private attest() {
    this.owned(this.root, true);
    this.owned(this.unit, true);
    if (realpathSync(this.unit) !== this.unit) throw Error('MQTT target changed');
    const run = path.join(this.unit, 'run');
    const stat = this.owned(run, false);
    if (
      stat.size > 65536 ||
      !(stat.mode & 0o100) ||
      !this.expectedRunShas.includes(createHash('sha256').update(readFileSync(run)).digest('hex'))
    )
      throw Error('MQTT run script changed');
    this.owned(this.binary, false);
    for (const file of [run, this.binary]) {
      const owner = this.readCommand(path.join(this.prefix, 'bin/dpkg-query'), ['-S', file]);
      if (owner !== 'mosquitto: ' + file) throw Error('MQTT package identity changed');
    }
    const marker = path.join(this.unit, 'down');
    try {
      this.owned(marker, false);
      return false;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
      throw error;
    }
  }

  private status() {
    const value = this.readCommand(path.join(this.prefix, 'bin/sv'), ['status', this.unit]);
    const stopped = 'down: ' + this.unit + ': ';
    if (value.startsWith(stopped) && /^\d+s(?:[;,]|$)/.test(value.slice(stopped.length)))
      return { state: 'stopped' as const, identity: null };
    const running = 'run: ' + this.unit + ': ';
    const match = value.startsWith(running)
      ? /^\(pid ([1-9]\d*)\) \d+s(?:[;,]|$)/.exec(value.slice(running.length))
      : null;
    if (!match) throw Error('MQTT supervisor state unknown');
    const proc = path.join(this.procRoot, match[1]!);
    this.owned(proc, true);
    if (realpathSync(path.join(proc, 'exe')) !== this.binary)
      throw Error('MQTT executable identity changed');
    const ticks = () =>
      readFileSync(path.join(proc, 'stat'), 'utf8').split(') ').at(-1)?.split(' ')[19];
    const start = ticks();
    if (!start || !/^\d+$/.test(start)) throw Error('MQTT process identity unknown');
    const again = this.readCommand(path.join(this.prefix, 'bin/sv'), ['status', this.unit]);
    if (!again.startsWith(running + '(pid ' + match[1] + ') ') || ticks() !== start)
      throw Error('MQTT process identity changed');
    return { state: 'running' as const, identity: match[1] + ':' + start };
  }

  inspect(): Observation {
    try {
      const autostart = this.attest();
      const { state } = this.status();
      return { verified: true, state, autostart };
    } catch {
      return { verified: false, state: 'unknown', autostart: null };
    }
  }

  async apply(operation: string | undefined) {
    if (!actions.includes(operation as Action)) throw Error('Unsupported MQTT operation');
    const policy = this.attest();
    const before = this.status();
    if (operation === 'enable' || operation === 'disable') {
      const desired = operation === 'enable';
      if (policy !== desired)
        await this.writeCommand(
          path.join(this.prefix, 'bin', desired ? 'sv-enable' : 'sv-disable'),
          ['mosquitto'],
          this.root,
        );
      // Termux sv-enable/sv-disable can return before the supervisor settles.
      // An unchanged policy is idempotent and must not imply a lifecycle change.
      const expected = policy === desired ? before.state : desired ? 'running' : 'stopped';
      const deadline = Date.now() + 5000;
      do {
        const observed = this.inspect();
        if (observed.verified && observed.autostart === desired && observed.state === expected)
          return observed;
        if (Date.now() >= deadline) break;
        await delay(350);
      } while (true);
      throw Error('MQTT autostart readback unverified');
    }
    if (
      (operation === 'start' && before.state !== 'stopped') ||
      (operation !== 'start' && before.state !== 'running')
    )
      throw Error('MQTT state changed; refresh before action');
    await this.writeCommand(
      path.join(this.prefix, 'bin/sv'),
      ['-w', '8', operation!, this.unit],
      this.root,
    );
    const autostart = this.attest();
    const after = this.status();
    if (
      autostart !== policy ||
      after.state !== (operation === 'stop' ? 'stopped' : 'running') ||
      (operation === 'restart' && after.identity === before.identity)
    )
      throw Error('MQTT lifecycle readback unverified');
    return { verified: true, state: after.state, autostart };
  }
}
