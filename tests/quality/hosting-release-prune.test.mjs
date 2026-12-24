import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import {
  reviewReleasePrune,
  deleteReviewedRelease,
} from '../../src/modules/host/hosting-release-prune.ts';

for (const kind of ['node', 'python']) {
  test(kind + ' release prune protects references, stale revisions and independent files', (t) => {
    const folder = mkdtempSync(path.join(os.tmpdir(), 'hlc-release-prune-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const active = 'r-' + 'a'.repeat(32);
    const release = 'r-' + 'b'.repeat(32);
    const releases = path.join(folder, 'releases');
    const target = path.join(releases, release);
    const data = path.join(folder, 'data');
    for (const dir of [releases, path.join(releases, active), target, data])
      mkdirSync(dir, { mode: 0o700 });
    const outside = path.join(data, 'app.db');
    writeFileSync(outside, 'preserved', { mode: 0o600 });
    const dependency = path.join(target, kind === 'node' ? 'node_modules' : 'venv');
    mkdirSync(dependency, { mode: 0o700 });
    symlinkSync(outside, path.join(dependency, 'opaque-link'));
    const file = path.join(target, 'source.txt');
    writeFileSync(file, 'source', { mode: 0o600 });
    const selection = { kind, folder, release, protectedReleases: [active], revision: 'current' };
    assert.throws(() => reviewReleasePrune({ ...selection, release: active }), /Protected/);
    const review = reviewReleasePrune(selection);
    writeFileSync(file, 'changed source');
    assert.throws(() => deleteReviewedRelease(selection, review.revision), /revision changed/);
    assert.equal(existsSync(target), true);
    const fresh = reviewReleasePrune(selection);
    assert.throws(
      () => deleteReviewedRelease({ ...selection, revision: 'changed' }, fresh.revision),
      /revision changed/,
    );
    assert.equal(deleteReviewedRelease(selection, fresh.revision).deleted, release);
    assert.equal(existsSync(target), false);
    assert.equal(existsSync(path.join(releases, active)), true);
    assert.equal(readFileSync(outside, 'utf8'), 'preserved');
  });
}
