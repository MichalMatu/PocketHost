import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  AtomicReplacementDurabilityError,
  writeAtomicReplacement,
} from '../../src/modules/host/atomic-replacement.ts';

function fixture(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-atomic-replacement-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const target = path.join(folder, 'marker');
  const temporary = path.join(folder, '.stage');
  fs.writeFileSync(target, 'previous', { mode: 0o600 });
  return { target, temporary };
}

function unchanged(target, temporary) {
  assert.equal(fs.readFileSync(target, 'utf8'), 'previous');
  assert.equal(fs.existsSync(temporary), false);
}

test('atomic replacement preserves the requested mode and optional flush', (t) => {
  const { target, temporary } = fixture(t);
  const original = fs.fsyncSync;
  const flush = t.mock.method(fs, 'fsyncSync', (fd) => original(fd));
  try {
    writeAtomicReplacement(temporary, target, 'first');
    assert.equal(flush.mock.callCount(), 0);
    writeAtomicReplacement(temporary, target, 'next', { mode: 0o700, flush: true });
    assert.equal(flush.mock.callCount(), 2);
    assert.equal(fs.readFileSync(target, 'utf8'), 'next');
    assert.equal(fs.statSync(target).mode & 0o777, 0o700);
    assert.equal(fs.existsSync(temporary), false);
  } finally {
    flush.mock.restore();
  }
});

test('partial write failure removes only our staging file and retains the old marker', (t) => {
  const { target, temporary } = fixture(t);
  const failure = new Error('injected partial write');
  const original = fs.writeFileSync;
  const write = t.mock.method(fs, 'writeFileSync', (fd) => {
    original(fd, 'partial');
    throw failure;
  });
  try {
    assert.throws(
      () => writeAtomicReplacement(temporary, target, 'new'),
      (e) => e === failure,
    );
    unchanged(target, temporary);
  } finally {
    write.mock.restore();
  }
});

test('flush failure preserves the previous file and removes staging', (t) => {
  const { target, temporary } = fixture(t);
  const failure = new Error('injected flush failure');
  const flush = t.mock.method(fs, 'fsyncSync', () => {
    throw failure;
  });
  try {
    assert.throws(
      () => writeAtomicReplacement(temporary, target, 'new', { flush: true }),
      (e) => e === failure,
    );
    unchanged(target, temporary);
  } finally {
    flush.mock.restore();
  }
});

test('rename failure retains the previous file and removes staging', (t) => {
  const { target, temporary } = fixture(t);
  const failure = new Error('injected rename failure');
  const rename = t.mock.method(fs, 'renameSync', () => {
    throw failure;
  });
  try {
    assert.throws(
      () => writeAtomicReplacement(temporary, target, 'new'),
      (e) => e === failure,
    );
    unchanged(target, temporary);
  } finally {
    rename.mock.restore();
  }
});

test('exclusive staging collision never removes or overwrites the existing file', (t) => {
  const { target, temporary } = fixture(t);
  fs.writeFileSync(temporary, 'other');
  assert.throws(() => writeAtomicReplacement(temporary, target, 'new'), { code: 'EEXIST' });
  assert.equal(fs.readFileSync(temporary, 'utf8'), 'other');
  assert.equal(fs.readFileSync(target, 'utf8'), 'previous');
});

test('cleanup failure reports both errors without changing the existing marker', (t) => {
  const { target, temporary } = fixture(t);
  const failure = new Error('injected rename failure');
  const cleanup = new Error('injected cleanup failure');
  const rename = t.mock.method(fs, 'renameSync', () => {
    throw failure;
  });
  const remove = t.mock.method(fs, 'rmSync', () => {
    throw cleanup;
  });
  try {
    assert.throws(
      () => writeAtomicReplacement(temporary, target, 'new'),
      (e) => e instanceof AggregateError && e.errors[0] === failure && e.errors[1] === cleanup,
    );
    assert.equal(fs.readFileSync(target, 'utf8'), 'previous');
    assert.equal(fs.readFileSync(temporary, 'utf8'), 'new');
  } finally {
    remove.mock.restore();
    rename.mock.restore();
  }
});

test('post-rename directory flush failure reports visible revision and never runs staging cleanup', (t) => {
  const { target, temporary } = fixture(t);
  const original = fs.fsyncSync;
  const failure = new Error('injected directory flush failure');
  const flush = t.mock.method(fs, 'fsyncSync', (fd) => {
    if (fs.fstatSync(fd).isDirectory()) throw failure;
    return original(fd);
  });
  const remove = t.mock.method(fs, 'rmSync', () => {
    throw new Error('unexpected cleanup after rename');
  });
  try {
    assert.throws(
      () => writeAtomicReplacement(temporary, target, 'new', { flush: true }),
      (error) =>
        error instanceof AtomicReplacementDurabilityError &&
        error.visible === true &&
        error.cause === failure,
    );
    assert.equal(fs.readFileSync(target, 'utf8'), 'new');
    assert.equal(fs.existsSync(temporary), false);
    assert.equal(remove.mock.callCount(), 0);
  } finally {
    remove.mock.restore();
    flush.mock.restore();
  }
});
