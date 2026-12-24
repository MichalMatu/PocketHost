import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runPythonForeground } from '../../src/modules/host/python-foreground.ts';

const fixture = (folder, args) => ({
  executable: process.execPath,
  args,
  cwd: folder,
  environment: {},
});

test('foreground child exits normally and releases its session marker', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'python-foreground-'));
  const marker = path.join(folder, 'session.jsonl');
  try {
    const result = await runPythonForeground(
      fixture(folder, ['-e', 'setTimeout(() => {}, 250)']),
      marker,
      new AbortController().signal,
    );
    assert.deepEqual(result, { code: 0, signal: null });
    assert.equal(existsSync(marker), false);
  } finally {
    if (!existsSync(marker)) rmSync(folder, { recursive: true, force: true });
  }
});

test('existing session marker blocks launch and is not overwritten', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'python-foreground-'));
  const marker = path.join(folder, 'session.jsonl');
  try {
    writeFileSync(marker, 'unresolved', { mode: 0o600 });
    await assert.rejects(
      runPythonForeground(
        fixture(folder, ['-e', 'process.exit(99)']),
        marker,
        new AbortController().signal,
      ),
      /EEXIST/,
    );
    assert.equal(readFileSync(marker, 'utf8'), 'unresolved');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('cancellation relays TERM to the exact child session and releases the marker', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'python-foreground-'));
  const marker = path.join(folder, 'session.jsonl');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    const result = await runPythonForeground(
      fixture(folder, ['-e', 'setInterval(() => {}, 1000)']),
      marker,
      controller.signal,
    );
    assert.equal(result.signal, 'SIGTERM');
    assert.equal(existsSync(marker), false);
  } finally {
    clearTimeout(timer);
    if (!existsSync(marker)) rmSync(folder, { recursive: true, force: true });
  }
});

test('pre-cancelled invocation never creates a marker or starts a process', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'python-foreground-'));
  const marker = path.join(folder, 'session.jsonl');
  try {
    await assert.rejects(
      runPythonForeground(fixture(folder, ['-e', 'process.exit(99)']), marker, AbortSignal.abort()),
      /cancelled/,
    );
    assert.equal(existsSync(marker), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
