import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubAccount, type GitHubAccountHost } from './github-account.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const ID = /^[A-Za-z0-9._-]{1,200}$/;
const SHA = /^[a-f0-9]{40}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Binding = {
  repository: string;
  branch: 'agent-control';
  hostId: string;
  installationId: string;
};
type SetupStatus = {
  state: 'not-prepared' | 'prepared-disabled' | 'configured' | 'unverified';
  version: string | null;
  sourceSha: string | null;
  service: 'running' | 'stopped' | 'unverified';
  binding: Binding | null;
  legacyBinding: Binding | null;
  retention: number | null;
};
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('invalid-agent-state');
  return value as Record<string, unknown>;
}
function privateJson(file: string) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid?.() ||
      stat.mode & 0o077 ||
      stat.size > 8192
    )
      throw Error('invalid-agent-state');
    return record(JSON.parse(readFileSync(fd, 'utf8')));
  } finally {
    closeSync(fd);
  }
}
function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}
function exists(file: string) {
  try {
    lstatSync(file);
    return true;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}
export function legacyAgentRoot(home: string) {
  return path.join(home, '.local/state/local-agent/termux');
}
export function managedAgentRoot(home: string) {
  return path.join(home, '.local/state/pockethost/local-agent');
}
/** A prepared directory is not a cutover. A completed pairing selects the managed
 * transport, including when deliberately stopped later; never silently redirect
 * a subsequent operation to the legacy agent if its binding becomes unreadable.
 */
export function selectedAgentRoot(home: string) {
  const managed = managedAgentRoot(home);
  const legacy = legacyAgentRoot(home);
  try {
    if (!exists(managed)) return legacy;
    if (exists(path.join(managed, 'paired.json'))) return managed;
    return exists(legacy) ? legacy : managed;
  } catch {
    return managed; // Fail closed on ambiguous state, not by adopting legacy.
  }
}
export function agentPathParents(home: string, root: string) {
  const relative = path.relative(home, root);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
    throw Error('invalid-agent-root');
  const folders = [home];
  for (const part of relative.split(path.sep)) folders.push(path.join(folders.at(-1)!, part));
  return folders;
}
function binding(config: Record<string, unknown>): Binding {
  const url = typeof config.repository === 'string' ? config.repository : '';
  const repository =
    url.startsWith('https://github.com/') && url.endsWith('.git')
      ? url.slice(19, -4)
      : url.startsWith('git@github.com:') && url.endsWith('.git')
        ? url.slice(15, -4)
        : '';
  if (
    !REPO.test(repository) ||
    config.branch !== 'agent-control' ||
    typeof config.host_id !== 'string' ||
    !ID.test(config.host_id) ||
    typeof config.installation_id !== 'string' ||
    !ID.test(config.installation_id)
  )
    throw Error('invalid-agent-binding');
  return {
    repository,
    branch: 'agent-control',
    hostId: config.host_id,
    installationId: config.installation_id,
  };
}
export function readLegacyBinding(home: string): Binding | null {
  try {
    return binding(privateJson(path.join(home, '.config/local-agent/termux.json')));
  } catch {
    return null;
  }
}
type PairRun = (input: string) => Promise<void>;
function runPair(input: string): Promise<void> {
  const script = fileURLToPath(new URL('../../../native/local-agent/pair.py', import.meta.url));
  return new Promise((resolve, reject) => {
    const child = spawn(PREFIX + '/bin/python3', ['-B', script], {
      stdio: ['pipe', 'ignore', 'ignore'],
      shell: false,
      env: { ...process.env, PYTHONNOUSERSITE: '1' },
    });
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      child.kill('SIGTERM');
    }, 360000);
    child.once('error', () => {
      clearTimeout(timer);
      reject(Error('agent-setup-unconfirmed'));
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && !expired) resolve();
      else reject(Error('agent-setup-unconfirmed'));
    });
    child.stdin.on('error', () => {
      /* close is authoritative */
    });
    child.stdin.end(input);
  });
}
export class ManagedAgentHost {
  private readonly home: string;
  private readonly prefix: string;
  private readonly account: Pick<GitHubAccountHost, 'agentRepositoryCredential'>;
  private readonly run: PairRun;
  private readonly statusRun: (service: string) => string;

  constructor(
    home = os.homedir(),
    prefix = PREFIX,
    account: Pick<GitHubAccountHost, 'agentRepositoryCredential'> = githubAccount,
    run: PairRun = runPair,
    statusRun = (service: string) => {
      const r = spawnSync(prefix + '/bin/sv', ['status', service], {
        encoding: 'utf8',
        timeout: 1500,
        maxBuffer: 4096,
      });
      return r.status === 0 ? (r.stdout ?? '') : '';
    },
  ) {
    this.home = home;
    this.prefix = prefix;
    this.account = account;
    this.run = run;
    this.statusRun = statusRun;
  }
  inspect(): SetupStatus {
    const empty: SetupStatus = {
      state: 'unverified',
      version: null,
      sourceSha: null,
      service: 'unverified',
      binding: null,
      legacyBinding: readLegacyBinding(this.home),
      retention: null,
    };
    try {
      const root = managedAgentRoot(this.home);
      if (!exists(root))
        return { ...empty, state: 'not-prepared' };
      for (const folder of [
        ...agentPathParents(this.home, root),
        path.join(root, 'runit'),
        path.join(root, 'runit/services'),
        path.join(root, 'runit/services/termux-agent'),
      ]) {
        const s = lstatSync(folder);
        if (
          !s.isDirectory() ||
          s.isSymbolicLink() ||
          realpathSync(folder) !== folder ||
          s.uid !== process.getuid?.() ||
          s.mode & 0o022
        )
          return empty;
      }
      const marker = privateJson(path.join(root, 'prepared.json'));
      const service = path.join(root, 'runit/services/termux-agent');
      const registration = path.join(this.prefix, 'var/service/pockethost-local-agent');
      const retention = record(marker.retention);
      if (
        marker.version !== 1 ||
        marker.service !== 'pockethost-local-agent' ||
        typeof marker.source_sha !== 'string' ||
        !SHA.test(marker.source_sha) ||
        typeof marker.upstream_version !== 'string' ||
        !/^\d+\.\d+\.\d+$/.test(marker.upstream_version) ||
        retention.host_result_compaction_enabled !== true ||
        retention.host_result_retention !== 50 ||
        retention.host_git_retention_enabled !== true ||
        !lstatSync(registration).isSymbolicLink() ||
        realpathSync(registration) !== service
      )
        return empty;
      const out: SetupStatus = {
        ...empty,
        sourceSha: marker.source_sha,
        version: marker.upstream_version,
        retention: 50,
      };
      const status = this.statusRun(service);
      out.service = status.startsWith('run: ' + service + ': ')
        ? 'running'
        : status.startsWith('down: ' + service + ': ')
          ? 'stopped'
          : 'unverified';
      if (!exists(path.join(root, 'config.json'))) {
        if (
          out.service === 'stopped' &&
          exists(path.join(service, 'down')) &&
          !exists(path.join(root, 'github-token')) &&
          !exists(path.join(root, 'INTAKE_PAUSED'))
        )
          out.state = 'prepared-disabled';
        return out;
      }
      const config = privateJson(path.join(root, 'config.json'));
      const verified = privateJson(path.join(root, 'paired.json'));
      const value = binding(config);
      if (
        config.enabled !== true ||
        config.pockethost_https_auth !== true ||
        config.host_result_compaction_enabled !== true ||
        config.host_result_retention !== 50 ||
        config.host_git_retention_enabled !== true ||
        !UUID.test(value.installationId) ||
        verified.version !== 1 ||
        verified.repository !== value.repository ||
        verified.branch !== value.branch ||
        verified.host_id !== value.hostId ||
        verified.installation_id !== value.installationId
      )
        return out;
      return { ...out, binding: value, state: 'configured' };
    } catch {
      return empty;
    }
  }
  async pair(repository: unknown, scopedToken?: unknown) {
    if (this.inspect().state !== 'prepared-disabled') throw Error('agent-not-prepared');
    const credential = await this.account.agentRepositoryCredential(repository, scopedToken);
    await this.run(JSON.stringify({ repository: credential.repository, token: credential.token }));
    const current = this.inspect();
    if (
      current.state !== 'configured' ||
      current.service !== 'running' ||
      current.binding?.repository !== credential.repository
    )
      throw Error('agent-setup-unconfirmed');
    return current;
  }
}
export const managedAgent = new ManagedAgentHost();
