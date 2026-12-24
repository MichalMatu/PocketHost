import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { retireNodeProject } from '../../src/modules/host/node-project-retirement.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { listRetainedProjectArchives } from '../../src/modules/host/hosting-retained-archives.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'pockethost-retained-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('HLC inventory reads legacy Node draft retention without moving files', async (t) => {
  const root = path.join(fixture(t), 'node');
  const projects = new NodeProjectHost(root);
  const project = projects.create('Node fixture');
  await retireNodeProject({
    root,
    id: project.id,
    approval: {
      approved: true,
      expectedRevision: 0,
      expectedCandidate: null,
      expectedActiveRelease: null,
    },
    inspect: () => projects.inspect(project.id),
    record: () => null,
    stopped: async () => false,
    detach: async () => assert.fail('Draft cannot detach runtime'),
    catalog: () => projects.list(),
  });
  assert.deepEqual(listRetainedProjectArchives(root, 'node'), [
    {
      id: project.id,
      kind: 'node',
      name: project.name,
      createdAt: project.createdAt,
      layout: 'draft',
      state: 'retained',
    },
  ]);
  assert.deepEqual(projects.list(), []);
  const partial = 'node-' + 'b'.repeat(32);
  mkdirSync(path.join(root + '-retired', partial), { mode: 0o700 });
  const result = listRetainedProjectArchives(root, 'node');
  assert.equal(result.find((entry) => entry.id === partial).state, 'needs-review');
  assert.equal(result.find((entry) => entry.id === project.id).state, 'retained');
});

test('HLC inventory recognizes Python draft and fences active/partial identities', (t) => {
  const root = path.join(fixture(t), 'python');
  const projects = new PythonProjectHost(root);
  const a = projects.create('Python fixture');
  const b = projects.create('Active fixture');
  const retired = path.join(root, '.retired');
  mkdirSync(retired, { mode: 0o700 });
  renameSync(path.join(root, a.id), path.join(retired, a.id));
  mkdirSync(path.join(retired, b.id), { mode: 0o700 });
  writeFileSync(path.join(retired, b.id, 'retirement.json'), '{}', { mode: 0o600 });
  const result = listRetainedProjectArchives(root, 'python');
  assert.equal(result.find((entry) => entry.id === a.id).state, 'retained');
  assert.equal(result.find((entry) => entry.id === b.id).state, 'needs-review');
  assert.equal(projects.inspect(b.id).id, b.id);
});

test('HLC inventory never follows a linked archive entry or exposes foreign metadata', (t) => {
  const parent = fixture(t);
  const root = path.join(parent, 'node');
  mkdirSync(root, { mode: 0o700 });
  mkdirSync(root + '-retired', { mode: 0o700 });
  const id = 'node-' + 'c'.repeat(32);
  symlinkSync(parent, path.join(root + '-retired', id));
  assert.deepEqual(listRetainedProjectArchives(root, 'node'), [
    { id, kind: 'node', name: null, createdAt: null, layout: 'unknown', state: 'needs-review' },
  ]);
});
