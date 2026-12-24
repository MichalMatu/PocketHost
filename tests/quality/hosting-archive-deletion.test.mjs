import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  linkSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import {
  deleteReviewedArchive,
  inspectArchiveDeletion,
  inspectActiveDraftDeletion,
  deleteReviewedActiveDraft,
} from '../../src/modules/host/hosting-archive-deletion.ts';

function fixture(t, kind) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'hlc-delete-review-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const name of ['projects', 'services', 'logs', 'registry', 'data', 'backups'])
    mkdirSync(path.join(home, name), { mode: 0o700 });
  const options = {
    kind,
    root: path.join(home, 'projects'),
    serviceRoot: path.join(home, 'services'),
    logRoot: path.join(home, 'logs'),
    registerFile: path.join(home, 'registry/services.json'),
    nodeDataRoot: path.join(home, 'data'),
    pythonContainer: 'pockethost-python-qa',
  };
  const host =
    kind === 'node' ? new NodeProjectHost(options.root) : new PythonProjectHost(options.root);
  const item = host.create('Archived fixture');
  const archive = kind === 'node' ? options.root + '-retired' : path.join(options.root, '.retired');
  mkdirSync(archive, { mode: 0o700 });
  const entry = path.join(archive, item.id);
  if (kind === 'node') mkdirSync(entry, { mode: 0o700 });
  renameSync(
    path.join(options.root, item.id),
    kind === 'node' ? path.join(entry, 'project') : entry,
  );
  const backup = path.join(home, 'backups', item.id + '.snapshot');
  writeFileSync(backup, 'independent-backup', { mode: 0o600 });
  return { options, host, item, entry, backup };
}

test('Node archive deletion review binds separate data identity and excludes backup and other project', (t) => {
  const { options, host, item, entry, backup } = fixture(t, 'node');
  const data = path.join(options.nodeDataRoot, item.id, 'db');
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const file = path.join(data, 'app.db');
  writeFileSync(file, 'data', { mode: 0o600 });
  const other = host.create('Other fixture');
  const review = () => inspectArchiveDeletion(options, item.id);
  const first = review();
  assert.equal(first.name, item.name);
  assert.deepEqual(
    first.scopes.map((scope) => scope.scope),
    ['archive', 'data'],
  );
  assert.equal(review().revision, first.revision);
  writeFileSync(file, 'new data');
  assert.notEqual(review().revision, first.revision);
  const linked = path.join(data, 'linked');
  symlinkSync(backup, linked);
  assert.throws(review, /entry|linked/);
  unlinkSync(linked);
  assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
  assert.equal(host.inspect(other.id).id, other.id);
  assert.equal(existsSync(entry), true);
  assert.equal(readFileSync(file, 'utf8'), 'new data');
});

test('Python draft deletion review is independent of active catalog capacity and fails closed on partial archive', (t) => {
  const { options, host, item, entry, backup } = fixture(t, 'python');
  for (let n = 0; n < 8; n++) host.create('Active fixture ' + n);
  const review = () => inspectArchiveDeletion(options, item.id);
  assert.equal(review().state, 'reviewed-retained');
  assert.equal(review().scopes.length, 1);
  writeFileSync(path.join(entry, 'retirement.json'), '{}', { mode: 0o600 });
  assert.throws(review, /reconciliation/);
  assert.equal(host.list().length, 8);
  assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
});

test('Node archive deletion review rejects a hardlinked backup when filesystem permits links', (t) => {
  const { options, item, entry, backup } = fixture(t, 'node');
  const data = path.join(options.nodeDataRoot, item.id, 'db');
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const linked = path.join(data, 'linked');
  try {
    linkSync(backup, linked);
  } catch (error) {
    if (['EACCES', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EROFS'].includes(error?.code)) {
      t.skip('Filesystem blocks hardlink creation; linked-file rejection cannot be exercised');
      return;
    }
    throw error;
  }
  assert.throws(() => inspectArchiveDeletion(options, item.id), /entry|linked/);
  assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
  assert.equal(existsSync(entry), true);
  unlinkSync(linked);
});

for (const kind of ['node', 'python']) {
  test(kind + ' exact archived deletion preserves independent backup and other project', (t) => {
    const { options, host, item, entry, backup } = fixture(t, kind);
    const other = host.create('Preserved project');
    const data = path.join(options.nodeDataRoot, item.id, 'db');
    if (kind === 'node') {
      mkdirSync(data, { recursive: true, mode: 0o700 });
      writeFileSync(path.join(data, 'app.db'), 'fixture database', { mode: 0o600 });
    }
    const review = inspectArchiveDeletion(options, item.id);
    const approval = { approved: true, name: item.name, expectedRevision: review.revision };
    assert.throws(
      () => deleteReviewedArchive(options, item.id, { ...approval, name: 'wrong' }),
      /name and current/,
    );
    assert.throws(
      () => deleteReviewedArchive(options, item.id, { ...approval, expectedRevision: 'stale' }),
      /name and current/,
    );
    assert.equal(existsSync(entry), true);
    assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
    const result = deleteReviewedArchive(options, item.id, approval);
    assert.deepEqual(result, { deleted: item.id, revision: review.revision });
    assert.equal(existsSync(entry), false);
    assert.equal(existsSync(path.join(options.nodeDataRoot, item.id)), false);
    assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
    assert.equal(host.inspect(other.id).id, other.id);
    assert.throws(() => deleteReviewedArchive(options, item.id, approval), /reconciliation/);
  });
}

test('interrupted archive deletion intent blocks repeat operation and restore admission', (t) => {
  const { options, item, entry, backup } = fixture(t, 'node');
  const review = inspectArchiveDeletion(options, item.id);
  writeFileSync(path.join(entry, '.delete-intent.json'), '{}', { mode: 0o600 });
  assert.throws(
    () =>
      deleteReviewedArchive(options, item.id, {
        approved: true,
        name: item.name,
        expectedRevision: review.revision,
      }),
    /reconciliation/,
  );
  assert.equal(existsSync(path.join(entry, 'project')), true);
  assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
});

for (const kind of ['node', 'python']) {
  test(kind + ' active draft deletion requires exact confirmation and preserves backup', (t) => {
    const { options, host, backup } = fixture(t, kind);
    const project = host.create('Active draft fixture');
    const folder = path.join(options.root, project.id);
    const review = inspectActiveDraftDeletion(options, project.id);
    assert.equal(review.scopes[0].scope, 'project');
    const approval = { approved: true, name: project.name, expectedRevision: review.revision };
    assert.throws(
      () =>
        deleteReviewedActiveDraft(options, project.id, { ...approval, expectedRevision: 'stale' }),
      /name and current/,
    );
    assert.equal(existsSync(folder), true);
    // An unresolved runtime operation or foreign artifact must block all deletion.
    const extra = path.join(folder, 'unknown');
    writeFileSync(extra, 'unknown', { mode: 0o600 });
    assert.throws(() => inspectActiveDraftDeletion(options, project.id), /never-provisioned/);
    unlinkSync(extra);
    const current = inspectActiveDraftDeletion(options, project.id);
    assert.deepEqual(
      deleteReviewedActiveDraft(options, project.id, {
        ...approval,
        expectedRevision: current.revision,
      }),
      {
        deleted: project.id,
        revision: current.revision,
      },
    );
    assert.equal(existsSync(folder), false);
    assert.equal(
      host.list().some((item) => item.id === project.id),
      false,
    );
    assert.equal(readFileSync(backup, 'utf8'), 'independent-backup');
  });
}
