import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

type Record = {
  version: 1;
  username: string;
  generation: string;
  salt: string;
  hash: string;
  loginRequired?: false;
};
type AccountState = { kind: 'unconfigured' | 'invalid' } | { kind: 'configured'; record: Record };

const USERNAME = /^[A-Za-z0-9._-]{1,64}$/;
const HEX_32 = /^[a-f0-9]{64}$/;
const HEX_16 = /^[a-f0-9]{32}$/;

export function validPanelPassword(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 128 &&
    Buffer.byteLength(value, 'utf8') >= 12 &&
    Buffer.byteLength(value, 'utf8') <= 128
  );
}

function uid() {
  const value = process.getuid?.();
  if (value === undefined) throw new Error('Unsupported account storage');
  return value;
}

function safeDirectory(path: string, privateOnly: boolean) {
  const stat = lstatSync(path);
  return (
    stat.isDirectory() &&
    stat.uid === uid() &&
    (privateOnly ? (stat.mode & 0o777) === 0o700 : (stat.mode & 0o022) === 0)
  );
}

function syncDirectory(path: string) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

function parseRecord(raw: string): Record {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('Invalid account');
  const r = value as Partial<Record>;
  if (
    (Object.keys(r).length !== 5 && Object.keys(r).length !== 6) ||
    (Object.keys(r).length === 6 &&
      (!Object.hasOwn(r, 'loginRequired') || r.loginRequired !== false)) ||
    r.version !== 1 ||
    typeof r.username !== 'string' ||
    !USERNAME.test(r.username) ||
    typeof r.generation !== 'string' ||
    !HEX_16.test(r.generation) ||
    typeof r.salt !== 'string' ||
    !HEX_16.test(r.salt) ||
    typeof r.hash !== 'string' ||
    !HEX_32.test(r.hash)
  )
    throw new Error('Invalid account');
  return r as Record;
}

async function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      Buffer.from(salt, 'hex'),
      32,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function makePanelAccount(username: unknown, password: unknown): Promise<Record> {
  if (typeof username !== 'string' || !USERNAME.test(username) || !validPanelPassword(password))
    throw new Error('Invalid account input');
  const salt = randomBytes(16).toString('hex');
  return {
    version: 1,
    username,
    generation: randomBytes(16).toString('hex'),
    salt,
    hash: (await derive(password, salt)).toString('hex'),
  };
}

export async function verifyPanelPassword(
  record: Record,
  username: unknown,
  password: unknown,
): Promise<boolean> {
  if (!validPanelPassword(password)) return false;
  const key = await derive(password, record.salt);
  return timingSafeEqual(key, Buffer.from(record.hash, 'hex')) && username === record.username;
}

/** Missing private directory is the only pre-activation state. Once created,
 * missing, partial or unsafe records fail closed. No hardlinks on Android. */
export class PanelAccountStore {
  readonly #directory: string;
  readonly #file: string;

  constructor(directory: string) {
    this.#directory = directory;
    this.#file = join(directory, 'account.json');
  }

  read(): AccountState {
    try {
      if (!safeDirectory(dirname(this.#directory), false)) return { kind: 'invalid' };
      try {
        if (!safeDirectory(this.#directory, true)) return { kind: 'invalid' };
      } catch (error) {
        return { kind: missing(error) ? 'unconfigured' : 'invalid' };
      }
      const fd = openSync(this.#file, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const s = fstatSync(fd);
        if (
          !s.isFile() ||
          s.uid !== uid() ||
          s.nlink !== 1 ||
          (s.mode & 0o777) !== 0o600 ||
          s.size < 1 ||
          s.size > 4096
        )
          return { kind: 'invalid' };
        return { kind: 'configured', record: parseRecord(readFileSync(fd, 'utf8')) };
      } finally {
        closeSync(fd);
      }
    } catch {
      return { kind: 'invalid' };
    }
  }

  /** Caller must be the explicit local setup adapter; never a LAN bootstrap. */
  initialize(record: Record) {
    if (this.read().kind !== 'unconfigured') throw new Error('Account already initialized');
    mkdirSync(this.#directory, { mode: 0o700 });
    syncDirectory(dirname(this.#directory));
    this.#write(record, null);
  }

  /** Generation check under an exclusive write lock prevents a stale password
   * change from overwriting concurrent local recovery. Interrupted writes
   * leave the previous account intact or fail closed during initial setup. */
  replace(expected: string, record: Record) {
    if (!safeDirectory(this.#directory, true)) throw new Error('Invalid account storage');
    this.#write(record, expected);
  }

  #write(record: Record, expected: string | null) {
    const lock = join(this.#directory, 'write.lock');
    const fd = openSync(lock, 'wx', 0o600);
    const pending = join(this.#directory, 'pending-' + randomBytes(16).toString('hex'));
    try {
      if (expected !== null) {
        const state = this.read();
        if (state.kind !== 'configured' || state.record.generation !== expected)
          throw new Error('Account changed');
      } else {
        try {
          lstatSync(this.#file);
          throw new Error('Account already exists');
        } catch (error) {
          if (!missing(error)) throw error;
        }
      }
      const output = openSync(pending, 'wx', 0o600);
      try {
        writeFileSync(output, JSON.stringify(record) + '\n');
        fsyncSync(output);
      } finally {
        closeSync(output);
      }
      renameSync(pending, this.#file);
      syncDirectory(this.#directory);
      const state = this.read();
      if (state.kind !== 'configured' || state.record.generation !== record.generation)
        throw new Error('Account write unconfirmed');
    } finally {
      closeSync(fd);
      rmSync(pending, { force: true });
      rmSync(lock, { force: true });
      syncDirectory(this.#directory);
    }
  }
}
