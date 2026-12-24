import path from 'node:path';

const MAX_SNAPSHOTS = 40;
const MAX_INVENTORY_ROWS = 2000;

/** A bounded overview cannot truthfully report a partial repository inventory. */
export class ResticInventoryPressure extends Error {}
const SNAPSHOT_ID = /^[a-f0-9]{64}$/;
const PROJECT_ID = /^(?:site|node|python)-[a-f0-9]{32}$/;
type InventoryKind = 'site' | 'node' | 'python';
export type SnapshotSelection = { id?: string; attempt?: string };

export interface ResticSnapshot {
  id: string;
  time: string;
  paths: string[];
  logicalBytes?: number;
  backupAttempt?: string | null;
}

export function snapshotArgs(
  backupTag: string,
  projectScoped: boolean,
  root: string,
  inventoryKind?: InventoryKind,
  selection?: SnapshotSelection,
) {
  if (selection?.id) return ['snapshots', '--json', selection.id];
  if (inventoryKind)
    return ['snapshots', '--json', '--group-by', 'paths', '--latest', String(MAX_SNAPSHOTS)];
  const args = ['snapshots', '--json', ...(inventoryKind ? [] : ['--tag', backupTag])];
  if (projectScoped && !inventoryKind) {
    if (selection?.attempt)
      args[args.length - 1] = backupTag + ',pockethost-attempt-' + selection.attempt;
    args.push('--path', root);
    if (!selection?.attempt) args.push('--group-by', '', '--latest', String(MAX_SNAPSHOTS));
  }
  return args;
}

function groupedInventoryRows(groups: unknown[]) {
  const rows: unknown[] = [];
  for (const value of groups) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('Invalid grouped Restic inventory');
    const group = value as Record<string, unknown>;
    if (
      !group.group_key ||
      typeof group.group_key !== 'object' ||
      Array.isArray(group.group_key) ||
      !Array.isArray(group.snapshots) ||
      group.snapshots.length > MAX_SNAPSHOTS
    )
      throw new Error('Invalid grouped Restic inventory');
    if (rows.length + group.snapshots.length > MAX_INVENTORY_ROWS)
      throw new ResticInventoryPressure('Project backup inventory exceeds the overview budget');
    rows.push(...group.snapshots);
  }
  return rows;
}

export function parseSnapshotRecords(
  output: string,
  state: string,
  root: string,
  backupTag: string,
  projectScoped: boolean,
  inventoryKind?: InventoryKind,
  selection?: SnapshotSelection,
): ResticSnapshot[] {
  const parsed: unknown = JSON.parse(output.trim());
  if (!Array.isArray(parsed)) throw new Error('Invalid Restic snapshot inventory');
  const data: unknown[] = inventoryKind ? groupedInventoryRows(parsed) : parsed;
  if (!inventoryKind && data.length > 2000) throw new Error('Invalid Restic snapshot inventory');
  const records: ResticSnapshot[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const snapshot = item as Record<string, unknown>;
    if (
      typeof snapshot.id !== 'string' ||
      !SNAPSHOT_ID.test(snapshot.id) ||
      typeof snapshot.time !== 'string' ||
      snapshot.time.length > 60 ||
      !Array.isArray(snapshot.paths) ||
      snapshot.paths.length > 8 ||
      !snapshot.paths.every((value) => typeof value === 'string' && value.length < 256)
    )
      continue;
    const source = inventoryKind ? String(snapshot.paths[0]) : root;
    if (inventoryKind) {
      const id = path.basename(source);
      if (
        !PROJECT_ID.test(id) ||
        !id.startsWith(inventoryKind + '-') ||
        source !== path.join(state, 'payloads', id) ||
        snapshot.paths.length !== 1 ||
        !Array.isArray(snapshot.tags) ||
        !snapshot.tags.includes('pockethost-project-' + id)
      )
        continue;
    } else {
      if (!snapshot.paths.includes(source)) continue;
      if ((backupTag === 'pockethost-node' || projectScoped) && snapshot.paths.length !== 1)
        continue;
      if (projectScoped && (!Array.isArray(snapshot.tags) || !snapshot.tags.includes(backupTag)))
        continue;
    }
    const attemptTags = Array.isArray(snapshot.tags)
      ? snapshot.tags.filter(
          (tag): tag is string => typeof tag === 'string' && tag.startsWith('pockethost-attempt-'),
        )
      : [];
    const attempt =
      attemptTags.length === 0
        ? undefined
        : attemptTags.length === 1 && /^pockethost-attempt-[a-f0-9]{32}$/.test(attemptTags[0]!)
          ? attemptTags[0]!.slice('pockethost-attempt-'.length)
          : null;
    if (
      (selection?.id && snapshot.id !== selection.id) ||
      (selection?.attempt && attempt !== selection.attempt)
    )
      continue;
    const summary = snapshot.summary as Record<string, unknown> | undefined;
    const logicalBytes = summary?.total_bytes_processed;
    records.push({
      id: snapshot.id,
      time: snapshot.time,
      paths: [source],
      ...(projectScoped && attempt !== undefined ? { backupAttempt: attempt } : {}),
      ...((backupTag === 'pockethost-node' || projectScoped) &&
      typeof logicalBytes === 'number' &&
      Number.isSafeInteger(logicalBytes) &&
      logicalBytes >= 0
        ? { logicalBytes }
        : {}),
    });
  }
  records.sort((a, b) => b.time.localeCompare(a.time));
  if (selection?.attempt && records.length !== data.length)
    throw new Error('Unconfirmed attempt inventory');
  if (selection) return records;
  if (!inventoryKind) return records.slice(0, MAX_SNAPSHOTS);
  const counts = new Map<string, number>();
  return records.filter((record) => {
    const source = record.paths[0]!;
    const count = (counts.get(source) ?? 0) + 1;
    counts.set(source, count);
    return count <= MAX_SNAPSHOTS;
  });
}
