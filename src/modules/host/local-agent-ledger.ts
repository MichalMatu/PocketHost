import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  readdirSync,
  realpathSync,
} from 'node:fs';
import path from 'node:path';

type ResultStatus = 'done' | 'failed' | 'unknown';
type Recent = { id: string; status: ResultStatus; at: string };
type Current = { id: string; since: string };
type Ledger = {
  claims: number | null;
  results: number | null;
  unresolved: number | null;
  orphan: number | null;
  current: Current[];
  recent: Recent[];
  latest: Recent | null;
};
const unavailable = (): Ledger => ({
  claims: null,
  results: null,
  unresolved: null,
  orphan: null,
  current: [],
  recent: [],
  latest: null,
});
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function readBounded(file: string, maxBytes: number): unknown {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stats = fstatSync(fd);
    if (!stats.isFile() || stats.size < 2 || stats.size > maxBytes)
      throw Error('untrusted-spool');
    const bytes = Buffer.alloc(stats.size + 1);
    const actual = readSync(fd, bytes, 0, bytes.length, 0);
    if (actual !== stats.size) throw Error('changed-spool');
    return JSON.parse(bytes.toString('utf8', 0, actual)) as unknown;
  } finally {
    closeSync(fd);
  }
}

/** Local ledger evidence only: an unresolved claim is not proof of execution,
 * and a local result is not proof of GitHub delivery. No arbitrary history cap.
 * Inspect filenames once, select bounded recent metadata and parse only those payloads.
 */
export function readAgentLedger(
  home: string,
  state: string,
  resolve: (file: string) => string = realpathSync,
  strict = false,
): Ledger {
  const out = unavailable();
  try {
    const relative = path.relative(home, state);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return out;
    let parent = home;
    for (const part of ['', ...relative.split(path.sep)]) {
      if (part) parent = path.join(parent, part);
      const entry = lstatSync(parent);
      if (!entry.isDirectory() || entry.isSymbolicLink() || resolve(parent) !== parent)
        return out;
    }
    const entries = (kind: 'claims' | 'results'): Set<string> | null => {
      try {
        const folder = path.join(state, kind);
        const entry = lstatSync(folder);
        if (!entry.isDirectory() || entry.isSymbolicLink() || resolve(folder) !== folder)
          return null;
        const names = new Set<string>();
        for (const item of readdirSync(folder, { withFileTypes: true })) {
          if (!item.name.endsWith('.json')) continue;
          if (!/^[A-Za-z0-9._-]{1,200}\.json$/.test(item.name) || !item.isFile()) return null;
          names.add(item.name);
        }
        return names;
      } catch {
        return null;
      }
    };
    const claims = entries('claims');
    const results = entries('results');
    out.claims = claims?.size ?? null;
    out.results = results?.size ?? null;
    if (!claims || !results) return out;
    out.unresolved = 0;
    out.orphan = 0;
    for (const name of claims) if (!results.has(name)) out.unresolved++;
    for (const name of results) if (!claims.has(name)) out.orphan++;
    type Entry = { name: string; mtime: number };
    const newest = (kind: 'claims' | 'results', names: Set<string>, limit: number) => {
      const selected: Entry[] = [];
      for (const name of names) {
        const completed = kind === 'claims' && results.has(name);
        if (completed && !strict) continue;
        const info = lstatSync(path.join(state, kind, name));
        if (!info.isFile() || info.isSymbolicLink() || !Number.isFinite(info.mtimeMs))
          throw Error('untrusted-ledger-entry');
        if (completed) continue;
        const entry = { name, mtime: info.mtimeMs };
        const position = selected.findIndex((previous) => previous.mtime < entry.mtime);
        if (position >= 0) selected.splice(position, 0, entry);
        else if (selected.length < limit) selected.push(entry);
        if (selected.length > limit) selected.pop();
      }
      return selected;
    };
    out.current = newest('claims', claims, 12).map((entry) => ({
      id: entry.name.slice(0, -5),
      since: new Date(entry.mtime).toISOString(),
    }));
    const recentEntries = newest('results', results, 24);
    for (const [index, entry] of recentEntries.entries()) {
      if (!claims.has(entry.name)) continue;
      try {
        const claim = readBounded(path.join(state, 'claims', entry.name), 4096);
        const spool = readBounded(path.join(state, 'results', entry.name), 262144);
        const id = entry.name.slice(0, -5);
        if (
          !record(claim) ||
          !record(spool) ||
          !record(spool.result) ||
          Object.keys(claim).sort().join(',') !== 'id,status,task_digest,version' ||
          claim.version !== 1 ||
          claim.id !== id ||
          claim.status !== 'execution_may_have_started' ||
          typeof claim.task_digest !== 'string' ||
          !/^[a-f0-9]{64}$/.test(claim.task_digest) ||
          spool.version !== 1 ||
          spool.id !== id ||
          spool.task_digest !== claim.task_digest ||
          !['done', 'failed', 'unknown'].includes(String(spool.status)) ||
          typeof spool.target_host_id !== 'string' ||
          !spool.target_host_id ||
          typeof spool.target_installation_id !== 'string' ||
          !spool.target_installation_id ||
          spool.result.id !== id ||
          spool.result.status !== spool.status ||
          (spool.result.task_digest !== undefined &&
            spool.result.task_digest !== claim.task_digest) ||
          (spool.result.target_host_id !== undefined &&
            spool.result.target_host_id !== spool.target_host_id) ||
          (spool.result.target_installation_id !== undefined &&
            spool.result.target_installation_id !== spool.target_installation_id)
        )
          continue;
        const recent = {
          id,
          status: spool.status as ResultStatus,
          at: new Date(entry.mtime).toISOString(),
        };
        out.recent.push(recent);
        if (index === 0) out.latest = recent;
      } catch {
        // Missing, raced, malformed or oversized result is never verified.
      }
    }
    return out;
  } catch {
    return unavailable();
  }
}
