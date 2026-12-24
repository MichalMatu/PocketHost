import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs';
import { TermuxFileRoots } from '../../src/modules/host/termux-file-roots.ts';

function demo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pockethost-h34-roots-'));
  const roots = {
    home: path.join(dir, 'home'),
    prefix: path.join(dir, 'prefix'),
    shared: path.join(dir, 'shared'),
  };
  for (const item of Object.values(roots)) mkdirSync(item);
  return { dir, roots, files: new TermuxFileRoots(roots) };
}
test('H3.4 full files operate in separately selected roots, including hidden files', () => {
  const { dir, roots, files } = demo();
  try {
    assert.ok(files.available().every((item) => item.available));
    files.apply('home', 'mkdir', 'folder');
    files.apply('home', 'save', '.hidden.txt', { content: 'private fixture' });
    files.apply('home', 'save', 'folder/text.md', { content: 'Initial text' });
    assert.equal(files.readText('home', '.hidden.txt').content, 'private fixture');
    assert.equal(
      files.list('home').entries.some((item) => item.name === '.hidden.txt'),
      true,
    );
    files.apply('home', 'copy', 'folder/text.md', { destination: 'folder/copy.md' });
    files.apply('home', 'move', 'folder/copy.md', { destination: 'folder/moved.md' });
    assert.equal(files.readText('home', 'folder/moved.md').content, 'Initial text');
    const image = Buffer.from([0, 254, 1, 2, 7]).toString('base64');
    files.apply('shared', 'upload', 'binary.bin', { base64: image });
    assert.equal(files.export('shared', 'binary.bin').base64, image);
    assert.deepEqual(files.list('prefix').entries, []);
    assert.throws(() => files.apply('home', 'delete', ''), /Root-level/);
    assert.throws(() => files.apply('home', 'delete', 'folder'), /not empty/);
    files.apply('home', 'delete', 'folder/moved.md');
    files.apply('home', 'delete', 'folder/text.md');
    files.apply('home', 'delete', 'folder');
    assert.equal(readFileSync(path.join(roots.shared, 'binary.bin')).length, 5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('H3.4 roots reject traversal, symlinks and out-of-root mutations', () => {
  const { dir, roots, files } = demo();
  const outside = path.join(dir, 'outside.txt');
  writeFileSync(outside, 'do not touch');
  try {
    symlinkSync(outside, path.join(roots.home, 'outside-link'));
    mkdirSync(path.join(roots.home, 'folder'));
    symlinkSync(roots.prefix, path.join(roots.home, 'folder', 'cross'));
    assert.equal(
      files.list('home').entries.find((item) => item.name === 'outside-link')?.kind,
      'link',
    );
    assert.throws(() => files.readText('home', 'outside-link'), /Linked path/);
    assert.throws(() => files.apply('home', 'delete', 'outside-link'), /Linked path/);
    assert.throws(() => files.list('home', 'folder/cross'), /Linked path/);
    assert.throws(
      () => files.apply('home', 'save', '../outside.txt', { content: 'bad' }),
      /Unsafe/,
    );
    assert.throws(
      () => files.apply('home', 'move', 'folder', { destination: '../outside.txt' }),
      /Unsafe/,
    );
    assert.throws(() => files.apply('invalid', 'mkdir', 'whoops'), /Unknown filesystem root/);
    assert.equal(readFileSync(outside, 'utf8'), 'do not touch');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('H3.4 copies and removes a bounded tree only after validating all nested entries', () => {
  const { dir, roots, files } = demo();
  try {
    files.apply('home', 'mkdir', 'original');
    files.apply('home', 'mkdir', 'original/deep');
    files.apply('home', 'save', 'original/deep/note.txt', { content: 'keep original' });
    files.apply('home', 'copy-tree', 'original', { destination: 'clone' });
    assert.equal(files.readText('home', 'clone/deep/note.txt').content, 'keep original');
    files.apply('home', 'delete-tree', 'clone');
    assert.equal(
      files.list('home').entries.some((item) => item.name === 'clone'),
      false,
    );
    assert.equal(files.readText('home', 'original/deep/note.txt').content, 'keep original');
    symlinkSync(roots.prefix, path.join(roots.home, 'original', 'foreign-link'));
    assert.throws(
      () => files.apply('home', 'copy-tree', 'original', { destination: 'unsafe' }),
      /Linked tree/,
    );
    assert.throws(() => files.apply('home', 'delete-tree', 'original'), /Linked tree/);
    assert.equal(files.readText('home', 'original/deep/note.txt').content, 'keep original');
    assert.throws(() => files.apply('home', 'delete-tree', ''), /Root-level/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('FR-02 generic file operations cannot expose or alter managed Local Agent state', () => {
  const { dir, roots, files } = demo();
  const agent = '.local/state/pockethost/local-agent';
  const secret = agent + '/github-token';
  const parent = '.local/state/pockethost';
  const denied = /Protected Local Agent state/;
  try {
    mkdirSync(path.join(roots.home, agent), { recursive: true });
    writeFileSync(path.join(roots.home, secret), 'synthetic secret');
    files.apply('home', 'save', parent + '/ordinary.txt', { content: 'allowed' });
    assert.equal(files.readText('home', parent + '/ordinary.txt').content, 'allowed');
    assert.deepEqual(
      files.list('home', parent).entries.map((item) => item.name),
      ['ordinary.txt'],
    );
    assert.throws(() => files.list('home', agent), denied);
    assert.throws(() => files.readText('home', secret), denied);
    assert.throws(() => files.export('home', secret), denied);
    assert.throws(() => files.apply('home', 'save', secret, { content: 'changed' }), denied);
    assert.throws(() => files.apply('home', 'delete', secret), denied);
    assert.throws(() => files.apply('home', 'mkdir', agent + '/extra'), denied);
    assert.throws(
      () => files.apply('home', 'upload', agent + '/extra', { base64: 'YQ==' }),
      denied,
    );
    for (const operation of ['copy', 'move']) {
      assert.throws(() => files.apply('home', operation, secret, { destination: 'copy' }), denied);
      assert.throws(
        () => files.apply('home', operation, parent + '/ordinary.txt', { destination: secret }),
        denied,
      );
    }
    for (const ancestor of [agent, parent, '.local/state', '.local']) {
      assert.throws(() => files.apply('home', 'delete-tree', ancestor), denied);
      for (const operation of ['copy-tree', 'move']) {
        assert.throws(
          () => files.apply('home', operation, ancestor, { destination: 'copy' }),
          denied,
        );
      }
    }
    assert.equal(readFileSync(path.join(roots.home, secret), 'utf8'), 'synthetic secret');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('generic file roots deny owner security records and legacy Agent state while preserving ordinary neighbors', () => {
  const { dir, roots, files } = demo();
  const state = '.local/state/pockethost';
  const targets = [
    ['home', state + '/panel-auth/account.json'],
    ['home', state + '/panel-auth-approval.json'],
    ['home', state + '/panel-auth-approval.json.lock'],
    ['home', state + '/panel-auth-approval.json.fixture'],
    ['home', state + '/panel-owner.json'],
    ['home', state + '/panel-owner.json.runit-123.tmp'],
    ['home', state + '/lan-gateway.json'],
    ['home', state + '/node-access-mode'],
    ['home', state + '/node-access-mode.pending-fixture'],
    ['home', state + '/node-owner-token'],
    ['home', '.local/state/local-agent/termux/github-token'],
    ['home', '.ssh/id_ed25519'],
    ['prefix', 'etc/ssh/ssh_host_ed25519_key'],
    ['prefix', 'var/service/pockethost-ssh/pockethost_authorized_keys'],
  ];
  try {
    for (const [root, relative] of targets) {
      const file = path.join(roots[root], relative);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, 'inert fixture');
    }
    for (const root of ['home', 'prefix']) {
      files.apply(root, 'save', 'ordinary.txt', { content: 'allowed' });
      files.apply(root, 'copy', 'ordinary.txt', { destination: 'copy.txt' });
      assert.equal(files.readText(root, 'copy.txt').content, 'allowed');
    }
    files.apply('home', 'save', state + '/node-owner-token-notes', { content: 'allowed' });
    assert.equal(files.readText('home', state + '/node-owner-token-notes').content, 'allowed');
    assert.deepEqual(
      files.list('home', state).entries.map(({ name }) => name),
      ['node-owner-token-notes'],
    );
    for (const [root, relative] of targets) {
      const denied = /Protected (owner security|Local Agent) state/;
      assert.throws(() => files.readText(root, relative), denied);
      assert.throws(() => files.export(root, relative), denied);
      assert.throws(() => files.apply(root, 'save', relative, { content: 'wrong' }), denied);
      assert.throws(() => files.apply(root, 'delete', relative), denied);
      assert.throws(
        () => files.apply(root, 'copy', relative, { destination: 'outside.txt' }),
        denied,
      );
      assert.throws(
        () => files.apply(root, 'move', 'ordinary.txt', { destination: relative }),
        denied,
      );
      assert.throws(
        () => files.apply(root, 'copy', 'ordinary.txt', { destination: relative }),
        denied,
      );
      assert.equal(readFileSync(path.join(roots[root], relative), 'utf8'), 'inert fixture');
    }
    for (const [root, ancestor] of [
      ['home', '.local'],
      ['home', '.local/state'],
      ['home', state],
      ['home', '.local/state/local-agent'],
      ['home', '.ssh'],
      ['prefix', 'etc'],
      ['prefix', 'var/service'],
    ]) {
      const denied = /Protected (owner security|Local Agent) state/;
      assert.throws(
        () => files.apply(root, 'copy-tree', ancestor, { destination: 'tree-copy' }),
        denied,
      );
      assert.throws(
        () => files.apply(root, 'move', ancestor, { destination: 'tree-move' }),
        denied,
      );
      assert.throws(() => files.apply(root, 'delete-tree', ancestor), denied);
    }
    const alias = new TermuxFileRoots({ ...roots, shared: roots.home });
    assert.throws(
      () => alias.readText('shared', state + '/node-owner-token'),
      /Protected owner security state/,
    );
    assert.equal(files.readText('home', 'ordinary.txt').content, 'allowed');
    assert.equal(files.readText('prefix', 'ordinary.txt').content, 'allowed');
    for (const [root, relative] of targets)
      assert.equal(readFileSync(path.join(roots[root], relative), 'utf8'), 'inert fixture');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
