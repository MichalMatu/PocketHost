import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { isIPv4 } from 'node:net';

const PREFIX = '/data/data/com.termux/files/usr';
const MAX_MESSAGES = 100;
const MAX_LINE = 65536;
const MAX_PAYLOAD = 4096;
const LEASE = 15000;
type Qos = 0 | 1 | 2;
type Target = { host: string; port: number };
const LOCAL: Target = { host: '127.0.0.1', port: 1883 };
const sameTarget = (a: Target, b: Target) => a.host === b.host && a.port === b.port;
const external = (target: Target) => !sameTarget(target, LOCAL);
export function mqttTarget(value: unknown): Target {
  if (value === undefined) return LOCAL;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== 'host,port'
  )
    throw new RangeError('Invalid MQTT broker');
  const { host, port } = value as Record<string, unknown>;
  if (
    typeof host !== 'string' ||
    !isIPv4(host) ||
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535
  )
    throw new RangeError('Invalid MQTT broker');
  const [a = -1, b = -1, , d = -1] = host.split('.').map(Number);
  if (
    !(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) ||
    d === 0 ||
    d === 255
  )
    throw new RangeError('External MQTT requires a private LAN IPv4 host');
  return { host, port };
}
type Message = {
  sequence: number;
  time: string;
  topic: string;
  payload: string;
  qos: Qos;
  retain: boolean;
  truncated: boolean;
};
type Session = {
  id: string;
  target: Target;
  filter: string;
  child: ChildProcessWithoutNullStreams;
  state: 'listening' | 'stopping' | 'closed' | 'failed';
  messages: Message[];
  sequence: number;
  dropped: number;
  line: string;
  skipping: boolean;
  timer?: NodeJS.Timeout;
};
type Launch = (
  name: 'mosquitto_sub' | 'mosquitto_pub',
  args: string[],
  target: Target,
) => ChildProcessWithoutNullStreams;
const qos = (v: unknown): v is Qos => v === 0 || v === 1 || v === 2;
export function mqttTopic(value: unknown, filter = false): string {
  if (
    typeof value !== 'string' ||
    !value ||
    Buffer.byteLength(value) > 256 ||
    Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    throw new RangeError('Invalid MQTT topic');
  const levels = value.split('/');
  if (
    filter
      ? value.startsWith('$share/') ||
        levels.some(
          (level, i) =>
            (level.includes('#') && (level !== '#' || i !== levels.length - 1)) ||
            (level.includes('+') && level !== '+'),
        )
      : /[#+]/.test(value)
  )
    throw new RangeError('Invalid MQTT topic');
  return value;
}
function object(content: string | undefined, keys: string[], optionalTarget = false) {
  if (!content || Buffer.byteLength(content) > 25000) throw new RangeError('Invalid MQTT input');
  const v: unknown = JSON.parse(content);
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).sort().join(',') !==
      [
        ...keys,
        ...(optionalTarget && Object.prototype.hasOwnProperty.call(v, 'target') ? ['target'] : []),
      ]
        .sort()
        .join(',')
  )
    throw new RangeError('Invalid MQTT input');
  return v as Record<string, unknown>;
}
function packageLaunch(name: 'mosquitto_sub' | 'mosquitto_pub', args: string[], target: Target) {
  const file = path.join(PREFIX, 'bin', name);
  const stat = lstatSync(file);
  if (
    !stat.isFile() ||
    stat.uid !== process.getuid?.() ||
    stat.nlink !== 1 ||
    !(stat.mode & 0o100) ||
    realpathSync(file) !== file
  )
    throw Error('MQTT client unavailable');
  const owner = spawnSync(path.join(PREFIX, 'bin/dpkg-query'), ['-S', file], {
    encoding: 'utf8',
    timeout: 1500,
    maxBuffer: 4096,
  });
  if (owner.status !== 0 || owner.stdout.trim() !== 'mosquitto: ' + file)
    throw Error('MQTT client unavailable');
  // Mosquitto 2.1 explicit empty config avoids inheriting user client options.
  return spawn(
    file,
    ['-o', '/dev/null', '-h', target.host, '-p', String(target.port), '-V', 'mqttv311', ...args],
    { stdio: 'pipe', shell: false },
  );
}

/** One explicit, leased local or private LAN subscription; no disk history or automatic publish. */
export class MqttExplorer {
  private session: Session | null = null;
  private readonly running: () => boolean;
  private readonly launch: Launch;
  constructor(running: () => boolean, launch: Launch = packageLaunch) {
    this.running = running;
    this.launch = launch;
  }
  private renew(s: Session) {
    if (s.timer) clearTimeout(s.timer);
    if (s.state !== 'listening') return;
    s.timer = setTimeout(() => {
      if (this.session === s) this.close();
    }, LEASE);
    s.timer.unref();
  }
  private snapshot(s: Session) {
    return {
      version: 1 as const,
      id: s.id,
      filter: s.filter,
      state: s.state,
      messages: s.messages.slice(),
      dropped: s.dropped,
      ...(external(s.target) ? { target: { ...s.target } } : {}),
    };
  }
  read(id: string) {
    const s = this.session;
    if (!s || s.id !== id) throw Error('MQTT subscription expired');
    this.renew(s);
    return this.snapshot(s);
  }
  closeLocal() {
    if (this.session && !external(this.session.target)) this.close();
  }
  close() {
    const s = this.session;
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    if (s.state !== 'listening') return;
    s.state = 'stopping';
    s.child.kill();
    const fallback = setTimeout(() => {
      if (s.state === 'stopping') s.child.kill('SIGKILL');
    }, 1000);
    fallback.unref();
  }
  private line(s: Session, line: string) {
    try {
      const row = JSON.parse(line) as Record<string, unknown>;
      if (
        typeof row.topic !== 'string' ||
        typeof row.payload !== 'string' ||
        !qos(row.qos) ||
        (row.retain !== 0 && row.retain !== 1 && typeof row.retain !== 'boolean')
      )
        throw Error('invalid');
      const truncated = row.topic.length > 512 || row.payload.length > 2048;
      s.messages.push({
        sequence: ++s.sequence,
        time: new Date().toISOString(),
        topic: row.topic.slice(0, 512),
        payload: row.payload.slice(0, 2048),
        qos: row.qos,
        retain: row.retain === 1 || row.retain === true,
        truncated,
      });
      if (s.messages.length > MAX_MESSAGES) {
        s.messages.shift();
        s.dropped++;
      }
    } catch {
      s.dropped++;
    }
  }
  private receive(s: Session, chunk: string) {
    if (s.state !== 'listening') return;
    for (const [i, part] of chunk.split('\n').entries()) {
      if (i > 0) {
        if (!s.skipping && s.line) this.line(s, s.line);
        s.line = '';
        s.skipping = false;
      }
      if (!s.skipping && s.line.length + part.length <= MAX_LINE) s.line += part;
      else if (!s.skipping) {
        s.line = '';
        s.skipping = true;
        s.dropped++;
      }
    }
  }
  private subscribe(filter: string, quality: Qos, target: Target) {
    if (!external(target) && !this.running()) throw Error('MQTT broker is not verified running');
    if (this.session?.state === 'listening' || this.session?.state === 'stopping')
      throw Error('MQTT subscription already active');
    const child = this.launch(
      'mosquitto_sub',
      ['-t', filter, '-q', String(quality), '-F', '%j', '-W', '1800'],
      target,
    );
    const s: Session = {
      id: randomBytes(16).toString('hex'),
      target,
      filter,
      child,
      state: 'listening',
      messages: [],
      sequence: 0,
      dropped: 0,
      line: '',
      skipping: false,
    };
    this.session = s;
    child.stdin.on('error', () => {});
    child.stdin.end();
    child.stderr.resume();
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.receive(s, chunk));
    child.once('error', () => {
      if (s.timer) clearTimeout(s.timer);
      s.state = 'failed';
    });
    child.once('close', (code) => {
      if (s.timer) clearTimeout(s.timer);
      s.state = s.state === 'stopping' || code === 0 ? 'closed' : 'failed';
    });
    this.renew(s);
    return this.snapshot(s);
  }
  private async publish(
    topic: string,
    payload: string,
    quality: Qos,
    retain: boolean,
    target: Target,
  ) {
    if (!external(target) && !this.running()) throw Error('MQTT broker is not verified running');
    if (
      this.session &&
      ['listening', 'stopping'].includes(this.session.state) &&
      !sameTarget(this.session.target, target)
    )
      throw Error('Disconnect the existing broker before changing target');
    const child = this.launch(
      'mosquitto_pub',
      [
        '-t',
        topic,
        '-q',
        String(quality),
        ...(retain ? ['-r'] : []),
        ...(payload ? ['-s'] : ['-n']),
      ],
      target,
    );
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(Error('MQTT publish unconfirmed'));
      }, 8000);
      child.stdout.resume();
      child.stderr.resume();
      child.once('error', () => {
        clearTimeout(timer);
        reject(Error('MQTT publish unconfirmed'));
      });
      child.once('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(Error('MQTT publish unconfirmed'));
      });
      child.stdin.on('error', () => {});
      child.stdin.end(payload || undefined);
    });
    return {
      version: 1 as const,
      published: true as const,
      topic,
      qos: quality,
      retain,
      ...(external(target) ? { target: { ...target } } : {}),
    };
  }
  async apply(name: string | undefined, content: string | undefined) {
    if (name === 'subscribe') {
      const v = object(content, ['filter', 'qos'], true);
      if (!qos(v.qos)) throw new RangeError('Invalid MQTT QoS');
      return this.subscribe(mqttTopic(v.filter, true), v.qos, mqttTarget(v.target));
    }
    if (name === 'stop') {
      const v = object(content, ['id']);
      if (!this.session || v.id !== this.session.id) throw Error('MQTT subscription expired');
      this.close();
      return this.snapshot(this.session);
    }
    if (name === 'publish') {
      const v = object(content, ['topic', 'payload', 'qos', 'retain'], true);
      if (
        typeof v.payload !== 'string' ||
        Buffer.byteLength(v.payload) > MAX_PAYLOAD ||
        !qos(v.qos) ||
        typeof v.retain !== 'boolean'
      )
        throw new RangeError('Invalid MQTT message');
      return this.publish(mqttTopic(v.topic), v.payload, v.qos, v.retain, mqttTarget(v.target));
    }
    throw new RangeError('Invalid MQTT explorer action');
  }
}
