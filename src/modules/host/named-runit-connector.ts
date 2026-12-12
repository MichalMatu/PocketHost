import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { digest, nodeLogRun } from './node-runit-probes.ts';
import { observeRunitProcess, readRunitState } from './termux-runit-process.ts';
import { PREFIX } from './termux-worker-scripts.ts';
import type { NamedConnector, NamedConnectorState } from './named-publication-host.ts';

const NAME = 'pockethost-named-tunnel';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** Fixed dedicated runit service. Never adopts existing connector services. */
export class NamedRunitConnector implements NamedConnector {
  private readonly folder: string;
  private readonly logs: string;
  private readonly tokenFile: string;
  private readonly run: string;
  private readonly directory: string;
  private readonly serviceRoot: string;
  private readonly logRoot: string;
  private readonly admin: TermuxServiceAdmin;

  constructor(
    directory: string,
    serviceRoot = path.join(PREFIX, 'var/service'),
    logRoot = path.join(PREFIX, 'var/log/sv'),
    admin = new TermuxServiceAdmin(serviceRoot),
  ) {
    this.directory = directory;
    this.serviceRoot = serviceRoot;
    this.logRoot = logRoot;
    this.admin = admin;
    this.folder = path.join(serviceRoot, NAME);
    this.logs = path.join(logRoot, NAME);
    this.tokenFile = path.join(directory, 'named-connector-token');
    // Paths are fixed internal values, not user input. Do not inherit admin tokens.
    const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
    this.run =
      '#!' +
      PREFIX +
      '/bin/sh\nexec ' +
      quote(PREFIX + '/bin/env') +
      ' -i PATH=' +
      quote(PREFIX + '/bin') +
      ' HOME=' +
      quote(directory) +
      ' TMPDIR=' +
      quote(PREFIX + '/tmp') +
      ' ' +
      quote(PREFIX + '/bin/cloudflared') +
      ' tunnel --no-autoupdate run --token-file ' +
      quote(this.tokenFile) +
      '\n';
  }

  private verify(tunnelId: string): void {
    if (!UUID.test(tunnelId)) throw Error('named-connector-identity-unverified');
    for (const dir of [
      this.directory,
      this.serviceRoot,
      this.logRoot,
      this.folder,
      this.logs,
      path.join(this.folder, 'log'),
    ]) {
      checkedDirectory(dir);
    }
    const identity = JSON.parse(
      privateText(path.join(this.folder, '.pockethost-named-tunnel.json')),
    );
    if (
      identity.owner !== 'pockethost-a8-named-tunnel' ||
      identity.tunnelId !== tunnelId ||
      identity.tokenDigest !== digest(privateText(this.tokenFile, 4096)) ||
      privateText(path.join(this.folder, 'run')) !== this.run ||
      privateText(path.join(this.folder, 'log/run')) !== nodeLogRun(this.logs) ||
      !this.admin.isRegistered(NAME)
    )
      throw Error('named-connector-identity-unverified');
  }

  status(tunnelId: string): NamedConnectorState {
    try {
      if (absent(this.folder)) return 'stopped';
      this.verify(tunnelId);
      const state = readRunitState(this.serviceRoot, NAME);
      if (state === 'stopped') return state;
      return observeRunitProcess(this.serviceRoot, NAME, state).status === 'observed'
        ? 'running'
        : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  async ensure(tunnelId: string, token: () => Promise<string>): Promise<void> {
    if (!UUID.test(tunnelId)) throw Error('named-connector-identity-unverified');
    if (absent(this.folder)) {
      for (const dir of [this.directory, this.serviceRoot, this.logRoot]) checkedDirectory(dir);
      if (
        (lstatSync(this.directory).mode & 0o077) !== 0 ||
        !absent(this.logs) ||
        !absent(this.tokenFile)
      )
        throw Error('named-connector-existing-artifact');
      const credential = await token();
      if (!/^[A-Za-z0-9+/_=-]{20,4096}$/.test(credential))
        throw Error('named-connector-invalid-token');
      const stage = path.join(this.serviceRoot, '.named-tunnel-' + randomUUID());
      mkdirSync(stage, { mode: 0o700 });
      mkdirSync(path.join(stage, 'log'), { mode: 0o700 });
      mkdirSync(this.logs, { mode: 0o700 });
      const write = (name: string, value: string, mode = 0o600) =>
        writeFileSync(path.join(stage, name), value, { flag: 'wx', mode });
      writeFileSync(this.tokenFile, credential, { flag: 'wx', mode: 0o600 });
      write('down', '');
      write('run', this.run, 0o700);
      write('log/run', nodeLogRun(this.logs), 0o700);
      write(
        '.pockethost-named-tunnel.json',
        JSON.stringify({
          owner: 'pockethost-a8-named-tunnel',
          tunnelId,
          tokenDigest: digest(credential),
        }) + '\n',
      );
      if (!absent(this.folder)) throw Error('named-connector-existing-artifact');
      renameSync(stage, this.folder);
      this.admin.registerProvisioned(NAME, { target: this.folder, runSha256: digest(this.run) });
    }
    this.verify(tunnelId);
    // Persist autostart once for the dedicated connector; no lifecycle change to
    // existing Quick Tunnel workers or other Cloudflare services.
    if (!absent(path.join(this.folder, 'down'))) await this.admin.apply('enable', NAME);
    if (this.status(tunnelId) !== 'running') await this.admin.apply('start', NAME);
    if (this.status(tunnelId) !== 'running') throw Error('named-connector-not-running');
  }
}
