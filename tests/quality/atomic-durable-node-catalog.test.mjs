import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AtomicReplacementDurabilityError } from '../../src/modules/host/atomic-replacement.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';

function source(version) {
  return {
    packageJson: {
      name: 'node-durability-fixture',
      version,
      scripts: { start: 'node server.mjs' },
    },
    packageLock: {
      name: 'node-durability-fixture',
      version,
      lockfileVersion: 3,
      packages: { '': { name: 'node-durability-fixture', version } },
    },
    serverSource: 'console.log("fixture")',
  };
}

test('Node catalog post-rename durability failure requires readback, not replay or rollback', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-durable-catalog-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const host = new NodeProjectHost(root);
  const project = host.create('Durability fixture');
  const previous = host.stage(project.id, source('1.0.0')).project;
  const original = fs.fsyncSync;
  const failure = new Error('directory flush failed after rename');
  const flush = t.mock.method(fs, 'fsyncSync', (fd) => {
    if (fs.fstatSync(fd).isDirectory()) throw failure;
    return original(fd);
  });
  try {
    assert.throws(
      () => host.stage(project.id, source('1.0.1'), previous.candidateRelease),
      (error) =>
        error instanceof AtomicReplacementDurabilityError &&
        error.visible === true &&
        error.cause === failure,
    );
  } finally {
    flush.mock.restore();
  }
  const visible = host.inspect(project.id);
  assert.notEqual(visible.candidateRelease, previous.candidateRelease);
  assert.equal(visible.previousCandidate, previous.candidateRelease);
  const releases = host.candidates(project.id);
  assert.equal(releases.length, 2);
  assert.equal(
    host.release(project.id, previous.candidateRelease).source.server,
    source('1.0.0').serverSource,
  );
  assert.equal(
    JSON.parse(host.release(project.id, visible.candidateRelease).source.manifest).version,
    '1.0.1',
  );
  assert.throws(
    () => host.stage(project.id, source('1.0.1'), previous.candidateRelease),
    /candidate changed/,
  );
  assert.equal(host.inspect(project.id).candidateRelease, visible.candidateRelease);
  assert.deepEqual(host.candidates(project.id), releases);
});
