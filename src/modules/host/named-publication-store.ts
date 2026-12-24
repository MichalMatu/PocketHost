import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomicReplacement } from './atomic-replacement.ts';
import { absent, checkedDirectory, privateText } from './node-runit-storage.ts';
import { publicationHostname, type NamedDnsRecord } from './cloudflare-named-api.ts';
import { isExternalTunnelDns } from './cloudflare-dns-transfer.ts';

export type NamedKind = 'site' | 'node' | 'python';
export type NamedPublication = {
  id: string;
  kind: NamedKind;
  siteId: string;
  mode: 'named';
  hostname: string;
  zoneId: string;
  dnsRecordId: string | null;
  /** Present only while a reviewed external transfer is pending or uncertain. */
  priorDns?: NamedDnsRecord;
  desired: 'published' | 'stopped';
  phase: 'preparing' | 'published' | 'removing' | 'unknown';
};

export type NamedState = {
  version: 1;
  accountId: string;
  tunnel: { name: string; id: string | null };
  publications: NamedPublication[];
};

const ID = /^[a-f0-9]{32}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MAX_SIZE = 64 * 1024;
export const NAMED_LIMIT = 24;

export function projectIdentity(kind: unknown, siteId: unknown): siteId is string {
  return (
    ['site', 'node', 'python'].includes(String(kind)) &&
    typeof siteId === 'string' &&
    new RegExp('^' + String(kind) + '-[a-f0-9]{32}$').test(siteId)
  );
}

function checkedState(value: NamedState): NamedState {
  if (
    !value ||
    value.version !== 1 ||
    !ID.test(value.accountId) ||
    !value.tunnel ||
    !/^pockethost-a8-[a-f0-9-]{36}$/.test(value.tunnel.name) ||
    (value.tunnel.id !== null && !UUID.test(value.tunnel.id)) ||
    !Array.isArray(value.publications) ||
    value.publications.length > NAMED_LIMIT
  )
    throw Error('named-publication-state-invalid');
  const hosts = new Set<string>();
  const projects = new Set<string>();
  const ids = new Set<string>();
  for (const item of value.publications) {
    if (
      !item ||
      !UUID.test(item.id) ||
      item.mode !== 'named' ||
      !projectIdentity(item.kind, item.siteId) ||
      !ID.test(item.zoneId) ||
      publicationHostname(item.hostname, '') !== item.hostname ||
      (item.dnsRecordId !== null && !ID.test(item.dnsRecordId)) ||
      (item.priorDns !== undefined &&
        (!isExternalTunnelDns(item.priorDns, item.hostname) ||
          item.phase === 'published' ||
          (item.dnsRecordId !== null && item.dnsRecordId !== item.priorDns.id))) ||
      !['published', 'stopped'].includes(item.desired) ||
      !['preparing', 'published', 'removing', 'unknown'].includes(item.phase) ||
      (item.phase === 'published' &&
        (!item.dnsRecordId || item.desired !== 'published' || !value.tunnel.id)) ||
      (item.phase === 'removing' && item.desired !== 'stopped') ||
      hosts.has(item.hostname) ||
      projects.has(item.siteId) ||
      ids.has(item.id)
    )
      throw Error('named-publication-state-invalid');
    hosts.add(item.hostname);
    projects.add(item.siteId);
    ids.add(item.id);
  }
  return value;
}

/** Durable local intent; no credential and no filesystem paths from a request. */
export class NamedPublicationStore {
  readonly directory: string;
  private readonly file: string;
  constructor(directory = path.join(path.dirname(os.homedir()), 'pockethost-private')) {
    this.directory = directory;
    this.file = path.join(directory, 'cloudflare-publications.json');
  }

  private verifyDirectory(): void {
    checkedDirectory(this.directory);
    if ((lstatSync(this.directory).mode & 0o077) !== 0)
      throw Error('named-publication-storage-unavailable');
  }

  read(): NamedState | null {
    if (absent(this.directory)) return null;
    this.verifyDirectory();
    if (absent(this.file)) return null;
    return checkedState(JSON.parse(privateText(this.file, MAX_SIZE)) as NamedState);
  }

  write(state: NamedState): void {
    checkedState(state);
    if (absent(this.directory)) mkdirSync(this.directory, { mode: 0o700 });
    this.verifyDirectory();
    if (!absent(this.file)) this.read();
    const raw = JSON.stringify(state) + '\n';
    if (Buffer.byteLength(raw) > MAX_SIZE) throw Error('named-publication-state-limit');
    writeAtomicReplacement(
      path.join(this.directory, '.named-publication-' + randomUUID()),
      this.file,
      raw,
      { flush: true },
    );
  }
}
