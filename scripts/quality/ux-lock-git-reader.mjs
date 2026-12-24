import { spawnSync } from 'node:child_process';

const sha = /^[0-9a-f]{40}$/;
const maxBuffer = 8 * 1024 * 1024;

/** Read immutable Git objects in bounded batches. Never consult worktree content.
 * Entries, modes and object identities come from the same exact tree as before.
 * Failed/buffer-limited batch acquisition falls back to original exact Git reads. */
export function createImmutableUxReader(root, git) {
  const trees = new Map();
  const blobs = new Map();

  function tree(revision) {
    if (!sha.test(revision)) throw Error('UX-LOCK requires an exact tree SHA');
    if (!trees.has(revision)) {
      const inventory = git(root, ['ls-tree', '-r', '-t', '-z', revision]).split('\0');
      if (inventory.pop() !== '') throw Error('UX-LOCK invalid immutable tree inventory');
      const entries = new Map();
      for (const record of inventory) {
        const match = /^([0-7]{6}) (blob|tree|commit) ([0-9a-f]{40})\t([\s\S]+)$/.exec(record);
        if (!match || entries.has(match[4])) throw Error('UX-LOCK invalid immutable tree entry');
        entries.set(match[4], { mode: match[1], type: match[2], oid: match[3] });
      }
      trees.set(revision, entries);
    }
    return trees.get(revision);
  }

  function prefetch(revision, files) {
    const entries = tree(revision);
    const ids = [
      ...new Set(
        files
          .map((file) => entries.get(file))
          .filter((entry) => entry?.type === 'blob' && !blobs.has(entry.oid))
          .map((entry) => entry.oid),
      ),
    ];
    for (let index = 0; index < ids.length; index += 24) {
      const batch = ids.slice(index, index + 24);
      const result = spawnSync('git', ['cat-file', '--batch'], {
        cwd: root,
        input: batch.join('\n') + '\n',
        timeout: 20000,
        maxBuffer,
      });
      // Same original read remains available for a large or unavailable batch.
      if (result.error || result.status !== 0 || !Buffer.isBuffer(result.stdout)) continue;
      const data = result.stdout;
      const acquired = new Map();
      let offset = 0;
      for (const oid of batch) {
        const newline = data.indexOf(10, offset);
        if (newline < 0) throw Error('UX-LOCK incomplete immutable object header');
        const match = /^([0-9a-f]{40}) blob (\d+)$/.exec(
          data.subarray(offset, newline).toString('ascii'),
        );
        const length = match ? Number(match[2]) : -1;
        if (
          !match ||
          match[1] !== oid ||
          !Number.isSafeInteger(length) ||
          length < 0 ||
          length > maxBuffer ||
          newline + 1 + length >= data.length ||
          data[newline + 1 + length] !== 10
        )
          throw Error('UX-LOCK invalid immutable object response');
        acquired.set(oid, data.subarray(newline + 1, newline + 1 + length).toString('utf8'));
        offset = newline + 2 + length;
      }
      if (offset !== data.length) throw Error('UX-LOCK unexpected immutable object payload');
      for (const [oid, content] of acquired) blobs.set(oid, content);
    }
  }

  function hasPath(revision, file) {
    return tree(revision).has(file);
  }

  function read(revision, file) {
    const entry = tree(revision).get(file);
    if (entry?.type === 'blob' && blobs.has(entry.oid)) return blobs.get(entry.oid);
    const content = git(root, ['show', revision + ':' + file]);
    if (entry?.type === 'blob') blobs.set(entry.oid, content);
    return content;
  }

  function readRegular(revision, file) {
    const entry = tree(revision).get(file);
    if (entry?.type !== 'blob' || !/^100(?:644|755)$/.test(entry.mode))
      throw Error('UX-LOCK refuses non-regular feature file: ' + file);
    return read(revision, file);
  }

  return { prefetch, hasPath, read, readRegular };
}
