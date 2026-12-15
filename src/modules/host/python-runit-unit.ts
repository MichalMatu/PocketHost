import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { writeAtomicReplacement } from './atomic-replacement.ts';
import { digest, nodeLogRun } from './node-runit-probes.ts';
import {
  resolvePythonReleaseLaunch,
  type PythonReleaseLaunchSpec,
} from './python-release-launcher.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const ENTRY = path.join(import.meta.dirname, 'python-runit-entry.ts');
const CONFIG = 'python-launch.json';
const IDENTITY = '.pockethost-python-unit.json';
const SESSION = 'python-session.jsonl';
export const PYTHON_SWITCH_INTENT = 'python-switch-intent.json';
export const PYTHON_ARCHIVE_INTENT = 'python-archive-intent.json';

export interface PythonUnitRecord {
  schema: 1;
  owner: 'pockethost-python-runit';
  name: string;
  configDigest: string;
  runDigest: string;
  logDigest: string;
}

function nameFor(id: string): string {
  if (!/^python-[a-f0-9]{32}$/.test(id)) throw new Error('Invalid Python project identity');
  return id;
}

function quote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

function script(folder: string, configDigest: string): string {
  return (
    '#!' +
    PREFIX +
    '/bin/sh\nexec ' +
    quote(PREFIX + '/bin/node') +
    ' ' +
    quote(ENTRY) +
    ' ' +
    quote(path.join(folder, CONFIG)) +
    ' ' +
    quote(configDigest) +
    '\n'
  );
}

export class PythonRunitUnit {
  private readonly serviceRoot: string;
  private readonly logRoot: string;
  private readonly admin: TermuxServiceAdmin;

  constructor(serviceRoot: string, logRoot: string, admin = new TermuxServiceAdmin(serviceRoot)) {
    this.serviceRoot = serviceRoot;
    this.logRoot = logRoot;
    this.admin = admin;
  }

  /** Trusted project adapter has reserved the port and attested the inactive
   * prepared release, settings and data. Publication is down-only.
   */
  provision(
    id: string,
    spec: PythonReleaseLaunchSpec,
    verifyCandidate: () => void,
    retained?: { logs: string; lifecycle: string | null },
  ): PythonUnitRecord {
    const name = nameFor(id);
    checkedDirectory(this.serviceRoot);
    checkedDirectory(this.logRoot);
    const target = path.join(this.serviceRoot, name);
    const logs = path.join(this.logRoot, name);
    if (!absent(target) || !absent(logs))
      throw new Error('Existing Python unit requires reconciliation');
    if (spec.phase !== 'start') throw new Error('Runit requires a start plan');
    verifyCandidate();
    resolvePythonReleaseLaunch(spec);
    const raw = JSON.stringify(spec) + '\n';
    if (Buffer.byteLength(raw) > 256 * 1024) throw new Error('Python launch spec too large');
    const configDigest = digest(raw);
    const run = script(target, configDigest);
    const log = nodeLogRun(logs);
    const record: PythonUnitRecord = {
      schema: 1,
      owner: 'pockethost-python-runit',
      name,
      configDigest,
      runDigest: digest(run),
      logDigest: digest(log),
    };
    const stage = path.join(this.serviceRoot, '.python-unit-' + randomUUID());
    mkdirSync(stage, { mode: 0o700 });
    mkdirSync(path.join(stage, 'log'), { mode: 0o700 });
    if (retained) {
      checkedDirectory(retained.logs);
      const proof = lstatSync(retained.logs);
      if ((proof.mode & 0o077) !== 0 || !absent(logs))
        throw new Error('Unverified retained Python logs');
      renameSync(retained.logs, logs);
      const moved = lstatSync(logs);
      if (!absent(retained.logs) || moved.ino !== proof.ino || moved.dev !== proof.dev)
        throw new Error('Retained Python logs move unconfirmed');
    } else mkdirSync(logs, { mode: 0o700 });
    const write = (file: string, content: string, mode = 0o600): void => {
      writeFileSync(path.join(stage, file), content, { flag: 'wx', mode });
    };
    write('down', '');
    write(CONFIG, raw);
    write('run', run, 0o700);
    write('log/run', log, 0o700);
    write(IDENTITY, JSON.stringify(record) + '\n');
    if (retained?.lifecycle) write('python-lifecycle.json', retained.lifecycle);
    verifyCandidate();
    if (!absent(target)) throw new Error('Python unit target appeared during provisioning');
    renameSync(stage, target);
    this.admin.registerProvisioned(name, { target, runSha256: record.runDigest });
    return this.verify(id);
  }

  /** Internal stopped-release replacement under the project lifecycle lock.
   * The caller persists switch intent and attests the stopped unit and candidate
   * before invoking this method. A partial write is never silently adopted.
   */
  replaceStopped(
    id: string,
    expectedDigest: string,
    spec: PythonReleaseLaunchSpec,
  ): PythonUnitRecord {
    const prior = this.verify(id);
    const folder = path.join(this.serviceRoot, prior.name);
    const intent = JSON.parse(privateText(path.join(folder, PYTHON_SWITCH_INTENT), 4096));
    const previous = JSON.parse(
      privateText(path.join(folder, CONFIG), 256 * 1024),
    ) as PythonReleaseLaunchSpec;
    if (
      prior.configDigest !== expectedDigest ||
      intent.previous !== expectedDigest ||
      !absent(path.join(folder, SESSION)) ||
      spec.phase !== 'start' ||
      spec.port !== previous.port ||
      spec.dataRoot !== previous.dataRoot ||
      JSON.stringify(spec.data) !== JSON.stringify(previous.data)
    )
      throw new Error('Stopped Python release replacement identity unverified');
    resolvePythonReleaseLaunch(spec);
    const raw = JSON.stringify(spec) + '\n';
    const configDigest = digest(raw);
    if (
      Buffer.byteLength(raw) > 256 * 1024 ||
      configDigest === expectedDigest ||
      intent.next !== configDigest
    )
      throw new Error('Invalid replacement launch specification');
    const run = script(folder, configDigest);
    const record = { ...prior, configDigest, runDigest: digest(run) };
    const replace = (name: string, value: string, mode = 0o600): void => {
      privateText(path.join(folder, name), 256 * 1024);
      writeAtomicReplacement(
        path.join(folder, '.python-switch-' + randomUUID()),
        path.join(folder, name),
        value,
        {
          mode,
          flush: true,
        },
      );
    };
    replace(CONFIG, raw);
    replace('run', run, 0o700);
    replace(IDENTITY, JSON.stringify(record) + '\n');
    this.admin.refreshProvisioned(id, {
      target: folder,
      previousRunSha256: prior.runDigest,
      runSha256: record.runDigest,
    });
    return this.verify(id);
  }

  verify(id: string): PythonUnitRecord {
    const name = nameFor(id);
    const folder = path.join(this.serviceRoot, name);
    const logs = path.join(this.logRoot, name);
    for (const dir of [this.serviceRoot, this.logRoot, folder, logs, path.join(folder, 'log')]) {
      checkedDirectory(dir);
    }
    const record = JSON.parse(privateText(path.join(folder, IDENTITY))) as PythonUnitRecord;
    if (
      record.schema !== 1 ||
      record.owner !== 'pockethost-python-runit' ||
      record.name !== name ||
      !/^[a-f0-9]{64}$/.test(record.configDigest) ||
      digest(privateText(path.join(folder, CONFIG), 256 * 1024)) !== record.configDigest ||
      digest(script(folder, record.configDigest)) !== record.runDigest ||
      digest(privateText(path.join(folder, 'run'))) !== record.runDigest ||
      digest(nodeLogRun(logs)) !== record.logDigest ||
      digest(privateText(path.join(folder, 'log/run'))) !== record.logDigest ||
      (lstatSync(path.join(folder, 'run')).mode & 0o111) === 0 ||
      (lstatSync(path.join(folder, 'log/run')).mode & 0o111) === 0 ||
      privateText(path.join(folder, 'down'), 64) !== '' ||
      !this.admin.isRegistered(name)
    )
      throw new Error('Python unit identity unverified');
    return record;
  }
}

/** Fixed entrypoint contract, shared by runit and tests. */
export function readPythonUnitLaunch(file: string, expectedDigest: string) {
  const folder = path.dirname(file);
  checkedDirectory(folder);
  if (
    !absent(path.join(folder, PYTHON_SWITCH_INTENT)) ||
    !absent(path.join(folder, PYTHON_ARCHIVE_INTENT)) ||
    path.basename(file) !== CONFIG ||
    !/^[a-f0-9]{64}$/.test(expectedDigest) ||
    !/^python-[a-f0-9]{32}$/.test(path.basename(folder))
  )
    throw new Error('Invalid Python runit launch identity');
  const raw = privateText(file, 256 * 1024);
  if (digest(raw) !== expectedDigest) throw new Error('Python launch specification changed');
  const spec = JSON.parse(raw) as PythonReleaseLaunchSpec;
  if (spec.phase !== 'start') throw new Error('Invalid Python runit phase');
  return { spec, marker: path.join(folder, SESSION) };
}
