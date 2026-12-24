import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { SSHConnectionsHost } from '../../src/modules/host/ssh-connections.ts';
import {
  writeArchivedWorkers,
  writeRunitRegistry,
} from '../../src/modules/host/termux-runit-registry.ts';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-atomic-metadata-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function checkFailure(t, directory, target, save) {
  const before = fs.readFileSync(target, 'utf8');
  const files = fs.readdirSync(directory).sort();
  const failure = new Error('injected partial write');
  const original = fs.writeFileSync;
  const write = t.mock.method(fs, 'writeFileSync', (fd) => {
    original(fd, 'partial');
    throw failure;
  });
  try {
    assert.throws(save, (error) => error === failure);
  } finally {
    write.mock.restore();
  }
  assert.equal(fs.readFileSync(target, 'utf8'), before);
  assert.deepEqual(fs.readdirSync(directory).sort(), files);

  const rename = t.mock.method(fs, 'renameSync', () => {
    throw failure;
  });
  try {
    assert.throws(save, (error) => error === failure);
  } finally {
    rename.mock.restore();
  }
  assert.equal(fs.readFileSync(target, 'utf8'), before);
  assert.deepEqual(fs.readdirSync(directory).sort(), files);
}

test('SSH profile save preserves prior metadata and cleans failed staging', (t) => {
  const root = fixture(t);
  const host = new SSHConnectionsHost(root);
  const input = { name: 'fixture', host: 'localhost', username: 'test', port: 22 };
  const [profile] = host.save(input);
  const directory = path.join(root, '.local/state/pockethost');
  checkFailure(t, directory, path.join(directory, 'ssh-connections.json'), () =>
    host.save({ ...input, port: 2222 }, profile.id),
  );
  assert.equal(host.find(profile.id).port, 22);
});

test('runit registry and archive clean only failed staging and retain their ledgers', (t) => {
  const root = fixture(t);
  const registry = path.join(root, 'registry.json');
  const archive = path.join(root, 'archive.json');
  writeRunitRegistry(registry, []);
  writeArchivedWorkers(archive, []);
  checkFailure(t, root, registry, () => writeRunitRegistry(registry, []));
  checkFailure(t, root, archive, () => writeArchivedWorkers(archive, []));
});
