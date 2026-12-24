import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { absent } from './node-runit-storage.ts';
import { readRecoveryRecord } from '../../shared/hosting-recovery-record.ts';
import { portFree } from './site-fleet-runtime-probes.ts';
import {
  assertRemovalSnapshot,
  directory,
  readStaticSiteRecord,
  removeStaticSiteTree,
  verifyStaticSiteTree,
} from './site-fleet-storage.ts';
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

  deletionReview(id: string, archived = false) {
    const source = this.folder(id, archived);
    const item = readEntry(source, id, this.firstPort);
    stopped(item.record);
    if (archived && !absent(this.folder(id))) throw new Error('Project identity collision');
    const tree = verifyStaticSiteTree(source);
    const revision = createHash('sha256')
      .update(JSON.stringify([id, archived, item.summary.revision, tree.revision]))
      .digest('hex');
    return {
      id,
      kind: 'static' as const,
      name: item.summary.name,
      layout: 'provisioned' as const,
      revision,
      scopes: [
        { scope: archived ? 'archive' : 'project', entries: tree.entries, bytes: tree.bytes },
      ],
      entries: tree.entries,
      bytes: tree.bytes,
      state: archived ? ('reviewed-retained' as const) : ('reviewed-stopped' as const),
    };
  }

  private approveDeletion(id: string, approval: unknown, archived: boolean) {
    const reviewed = this.deletionReview(id, archived);
    if (
      !approval ||
      typeof approval !== 'object' ||
      Array.isArray(approval) ||
      Object.keys(approval).sort().join(',') !== 'approved,expectedRevision,name' ||
      !('approved' in approval) ||
      approval.approved !== true ||
      !('name' in approval) ||
      approval.name !== reviewed.name ||
      !('expectedRevision' in approval) ||
      approval.expectedRevision !== reviewed.revision
    )
      throw new Error('Explicit project name and current deletion revision required');
    return reviewed;
  }

  deleteArchived(id: string, approval: unknown) {
    const reviewed = this.approveDeletion(id, approval, true);
    const source = this.folder(id, true);
    // The old port may now belong to another project. Never probe or alter it.
    removeStaticSiteTree(source);
    if (!absent(source)) throw new Error('Archive deletion readback unconfirmed');
    return { deleted: id, revision: reviewed.revision };
  }

  async deleteActive(id: string, approval: unknown) {
    this.approveDeletion(id, approval, false);
    const source = this.folder(id);
    const item = readEntry(source, id, this.firstPort);
    if (!(await portFree(item.record.port))) throw new Error('Project port occupied');
    const reviewed = this.approveDeletion(id, approval, false);
    removeStaticSiteTree(source);
    if (!absent(source)) throw new Error('Project deletion readback unconfirmed');
    return { deleted: id, revision: reviewed.revision };
  }

  // Existing H2 compatibility entry point. New UI uses exact named review.
  async remove(id: string, expected: unknown, inspect: () => FleetProject) {
    const item = inspect();
    if (
      item.state !== 'stopped' ||
      readEntry(this.folder(id), id, this.firstPort).record.process ||
      !(await portFree(item.port))
    )
      throw new Error('Stop and verify the site before removal');
    assertRemovalSnapshot(inspect(), expected);
    removeStaticSiteTree(this.folder(id));
    return { deleted: id };
  }

  async restore(id: string, approval: unknown): Promise<void> {
    const source = this.folder(id, true);
    const item = readEntry(source, id, this.firstPort);
    approve(approval, item.summary.revision);
    stopped(item.record);
    const checkCatalog = () => {
      const active = this.active();
      if (active.length >= HOSTING_INSTALLED_LIMIT) throw new Error('Site limit reached');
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
