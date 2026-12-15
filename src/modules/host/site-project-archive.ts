import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { absent } from './node-runit-storage.ts';
import { readRecoveryRecord } from '../../shared/hosting-recovery-record.ts';
import { portFree } from './site-fleet-runtime-probes.ts';
import { directory, readStaticSiteRecord, removeStaticSiteTree, verifyStaticSiteTree } from './site-fleet-storage.ts';
import type { FleetProject, RecordOnDisk } from './site-fleet-contract.ts';

const ID = /^site-[a-f0-9]{32}$/;

function privateDirectory(folder: string): void {
  directory(folder);
  const proof = lstatSync(folder);
  if (proof.uid !== process.getuid?.() || (proof.mode & 0o077) !== 0)
    throw new Error('Untrusted static archive directory');
}

function stopped(record: RecordOnDisk): void {
  const recovery = readRecoveryRecord(record.recovery, 'stopped');
  if (record.process || recovery.desired !== 'stopped' || recovery.pending)
    throw new Error('Archive requires verified stopped project');
}

function readEntry(folder: string, id: string, firstPort: number) {
  privateDirectory(folder);
  const record = readStaticSiteRecord(folder, id, firstPort);
  const releases = readdirSync(path.join(folder, 'releases')).sort();
  const revision = createHash('sha256')
    .update(JSON.stringify([record, releases]))
    .digest('hex');
  return {
    record,
    summary: {
      id,
      name: record.name,
      port: record.port,
      activeRelease: record.activeRelease,
      releases: releases.length,
      createdAt: record.createdAt,
      revision,
    },
  };
}

function approve(input: unknown, revision: string): void {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).sort().join(',') !== 'approved,expectedRevision' ||
    !('approved' in input) ||
    input.approved !== true ||
    !('expectedRevision' in input) ||
    input.expectedRevision !== revision
  )
    throw new Error('Project changed or archive approval missing; refresh');
}

function move(source: string, destination: string): void {
  privateDirectory(source);
  privateDirectory(path.dirname(destination));
  const before = lstatSync(source);
  if (!absent(destination)) throw new Error('Project identity collision');
  renameSync(source, destination);
  const after = lstatSync(destination);
  if (!absent(source) || after.ino !== before.ino || after.dev !== before.dev)
    throw new Error('Archive move readback unconfirmed');
}

/** Static has no separate runtime unit. An atomic move keeps all releases and
 * the ownership record intact. Caller owns the existing fleet mutation queue. */
export class StaticProjectArchive {
  private readonly root: string;
  private readonly firstPort: number;
  private readonly active: () => FleetProject[];

  constructor(root: string, firstPort: number, active: () => FleetProject[]) {
    this.root = root;
    this.firstPort = firstPort;
    this.active = active;
  }

  private folder(id: string, archived = false): string {
    if (!ID.test(id)) throw new RangeError('Invalid static archive identity');
    privateDirectory(this.root);
    const parent = archived ? path.join(this.root, '.retired') : this.root;
    privateDirectory(parent);
    return path.join(parent, id);
  }

  revision(id: string): string {
    return readEntry(this.folder(id), id, this.firstPort).summary.revision;
  }

  list() {
    if (absent(this.root)) return [];
    privateDirectory(this.root);
    const root = path.join(this.root, '.retired');
    if (absent(root)) return [];
    privateDirectory(root);
    const ids = readdirSync(root).sort();
    if (ids.length > 32 || ids.some((id) => !ID.test(id)))
      throw new Error('Static archive inventory requires review');
    return ids.map((id) => {
      const item = readEntry(this.folder(id, true), id, this.firstPort);
      stopped(item.record);
      if (!absent(path.join(this.root, id))) throw new Error('Project identity collision');
      return item.summary;
    });
  }

  async archive(id: string, approval: unknown) {
    const source = this.folder(id);
    const item = readEntry(source, id, this.firstPort);
    approve(approval, item.summary.revision);
    stopped(item.record);
    if (!(await portFree(item.record.port))) throw new Error('Project port occupied');
    const current = readEntry(source, id, this.firstPort);
    approve(approval, current.summary.revision);
    stopped(current.record);
    verifyStaticSiteTree(source);
    if (this.list().length >= 32) throw new Error('Static archive limit reached');
    const root = path.join(this.root, '.retired');
    if (absent(root)) mkdirSync(root, { mode: 0o700 });
    move(source, this.folder(id, true));
    return { archived: id, revision: item.summary.revision };
  }

  deleteArchived(id: string, approval: unknown): { deleted: string } {
    const source = this.folder(id, true);
    const item = readEntry(source, id, this.firstPort);
    stopped(item.record);
    if (!absent(this.folder(id))) throw new Error('Project identity collision');
    if (
      !approval ||
      typeof approval !== 'object' ||
      Array.isArray(approval) ||
      Object.keys(approval).sort().join(',') !== 'approved,expectedRevision,name' ||
      !('name' in approval) ||
      approval.name !== item.summary.name ||
      !('approved' in approval) ||
      !('expectedRevision' in approval)
    )
      throw new Error('Explicit archived project name and revision required');
    approve(
      { approved: approval.approved, expectedRevision: approval.expectedRevision },
      item.summary.revision,
    );
    // The old port may now belong to another project. Never probe or alter
    // that service. Only this verified inactive archive tree is removed.
    removeStaticSiteTree(source);
    if (!absent(source)) throw new Error('Archive deletion readback unconfirmed');
    return { deleted: id };
  }

  async restore(id: string, approval: unknown): Promise<void> {
    const source = this.folder(id, true);
    const item = readEntry(source, id, this.firstPort);
    approve(approval, item.summary.revision);
    stopped(item.record);
    const checkCatalog = () => {
      const active = this.active();
      if (active.length >= 8) throw new Error('Site limit reached');
      if (active.some((site) => site.id === id || site.port === item.record.port))
        throw new Error('Project identity or port collision');
    };
    checkCatalog();
    if (!(await portFree(item.record.port))) throw new Error('Project port occupied');
    const current = readEntry(source, id, this.firstPort);
    approve(approval, current.summary.revision);
    stopped(current.record);
    verifyStaticSiteTree(source);
    checkCatalog();
    move(source, this.folder(id));
  }
}
