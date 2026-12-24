import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import { nodeHostingUnitName } from '../../shared/node-hosting-projection.ts';
import {
  FIRST_PORT,
  PORT_COUNT,
  type ProcessProof,
  type RuntimeRecord,
} from './node-runit-records.ts';

const PROJECT_LIMIT = HOSTING_INSTALLED_LIMIT;
const OBSERVATION_BUDGET_MS = 4000;

export type NodeCatalogRuntimeFact = {
  id: string;
  state: 'not-provisioned' | 'stopped' | 'running' | 'unknown';
};

type Observation = ProcessProof | 'down' | 'unknown';
type RecordRead = RuntimeRecord | null | undefined;

interface CatalogRuntimeReader {
  listIds(): string[];
  // The host's existing record() must attest project, unit and registry provenance.
  readRecord(id: string): RuntimeRecord | null;
  observe(id: string, release: string, deadline: number): Observation;
  unitState(id: string, deadline: number): 'running' | 'down' | 'unknown';
  ticks(pid: number): string | null;
  now(): number;
}

function readAll(
  ids: string[],
  reader: CatalogRuntimeReader,
  deadline: number,
): Map<string, RecordRead> | null {
  const records = new Map<string, RecordRead>();
  for (const id of ids) {
    if (reader.now() >= deadline) return null;
    try {
      const record = reader.readRecord(id);
      if (
        record &&
        (record.projectId !== id ||
          record.unit !== nodeHostingUnitName(id) ||
          record.owner !== 'pockethost-node-runit' ||
          !Number.isSafeInteger(record.port) ||
          record.port < FIRST_PORT ||
          record.port >= FIRST_PORT + PORT_COUNT)
      ) {
        records.set(id, undefined);
      } else {
        records.set(id, record);
      }
    } catch {
      records.set(id, undefined);
    }
  }
  return reader.now() < deadline ? records : null;
}

function conflicts(records: Map<string, RecordRead>): Set<number> {
  const seen = new Set<number>();
  const duplicate = new Set<number>();
  for (const record of records.values()) {
    if (!record) continue;
    if (seen.has(record.port)) duplicate.add(record.port);
    seen.add(record.port);
  }
  return duplicate;
}

/**
 * Internal presentation facts only, never lifecycle admission or HTTP readiness.
 * At most two inventory/record passes and one process observation per project.
 * All supervisor observations share one deadline; synchronous filesystem reads
 * are bounded by the existing host readers, not interruptible wall-clock probes.
 * A missing or changed record never becomes positive evidence.
 */
export function readNodeCatalogRuntimeFacts(
  reader: CatalogRuntimeReader,
): NodeCatalogRuntimeFact[] {
  const deadline = reader.now() + OBSERVATION_BUDGET_MS;
  const ids = reader.listIds();
  if (
    ids.length > PROJECT_LIMIT ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !/^node-[a-f0-9]{32}$/.test(id))
  ) {
    throw new Error('Invalid Node catalog inventory');
  }
  const unknown = (): NodeCatalogRuntimeFact[] => ids.map((id) => ({ id, state: 'unknown' }));
  const before = readAll(ids, reader, deadline);
  if (!before) return unknown();
  const beforeConflicts = conflicts(before);
  const incomplete = [...before.values()].includes(undefined);
  const observations = new Map<string, Observation>();
  for (const id of ids) {
    if (reader.now() >= deadline) return unknown();
    const record = before.get(id);
    if (!record || incomplete || beforeConflicts.has(record.port)) continue;
    try {
      if (record.desired === 'running' && record.activeRelease && record.process) {
        observations.set(id, reader.observe(id, record.activeRelease, deadline));
      } else if (record.desired === 'stopped' && record.process === null) {
        observations.set(id, reader.unitState(id, deadline) === 'down' ? 'down' : 'unknown');
      }
    } catch {
      observations.set(id, 'unknown');
    }
  }
  const after = readAll(ids, reader, deadline);
  if (!after) return unknown();
  const currentIds = reader.listIds();
  if (
    reader.now() >= deadline ||
    currentIds.length !== ids.length ||
    new Set(currentIds).size !== ids.length ||
    currentIds.some((id) => !before.has(id))
  ) {
    return unknown();
  }
  const afterConflicts = conflicts(after);
  const complete = !incomplete && ![...after.values()].includes(undefined);
  const facts = ids.map((id): NodeCatalogRuntimeFact => {
    const record = before.get(id);
    const current = after.get(id);
    if (record === null && current === null) return { id, state: 'not-provisioned' };
    const unknownFact: NodeCatalogRuntimeFact = { id, state: 'unknown' };
    if (
      !complete ||
      !record ||
      !current ||
      JSON.stringify(current) !== JSON.stringify(record) ||
      beforeConflicts.has(record.port) ||
      afterConflicts.has(record.port) ||
      reader.now() >= deadline
    ) {
      return unknownFact;
    }
    const proof = observations.get(id);
    if (record.desired === 'stopped' && record.process === null && proof === 'down') {
      return { id, state: 'stopped' };
    }
    if (
      record.desired === 'running' &&
      record.activeRelease &&
      record.process &&
      proof &&
      proof !== 'down' &&
      proof !== 'unknown' &&
      proof.pid === record.process.pid &&
      proof.ticks === record.process.ticks &&
      reader.ticks(proof.pid) === proof.ticks
    ) {
      return { id, state: 'running' };
    }
    return unknownFact;
  });
  return reader.now() < deadline ? facts : unknown();
}
