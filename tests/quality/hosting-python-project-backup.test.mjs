import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { backupPythonProject } from '../../src/modules/host/python-project-backup.ts';
import { restoreProjectBackup } from '../../src/modules/host/hosting-project-backup.ts';

test('Python project backup preserves verified sources, environment and retained draft identity', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'python-project-backup-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'projects');
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  for (const dir of [serviceRoot, logRoot]) mkdirSync(dir, { mode: 0o700 });
  const registerFile = path.join(home, 'registry.json');
  const state = path.join(home, 'project-restic');
  const container = 'pockethost-python-qa';
  const host = new PythonProjectHost(root);
  const { id } = host.create('Python backup fixture');
  const input = {
    repository: 'owner/repo',
    commit: 'a'.repeat(40),
    directory: '',
    files: { 'server.py': Buffer.from('print("fixture")') },
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [] },
    frontend: null,
    environment: {},
  };
  const first = host.stage(id, null, input).candidateRelease;
  const second = host.stage(id, first, { ...input, commit: 'b'.repeat(40) }).candidateRelease;
  const payload = path.join(state, 'payloads', id);
  const records = [];
  const run = async (_binary, args) => {
    if (args.includes('init')) {
      mkdirSync(path.join(state, 'repo'), { mode: 0o700 });
      writeFileSync(path.join(state, 'repo/config'), '{}');
    }
    if (args.includes('backup')) {
      const snapshot = String(records.length + 1).repeat(64);
      cpSync(payload, path.join(home, snapshot), { recursive: true });
      records.push({
        id: snapshot,
        time: '2026-12-16T00:00:0' + records.length + 'Z',
        paths: [payload],
        tags: args.filter((arg, index) => args[index - 1] === '--tag'),
      });
    }
    if (args.includes('snapshots')) {
      const tagIndex = args.indexOf('--tag');
      const requiredTags = tagIndex < 0 ? [] : args[tagIndex + 1].split(',');
      const rows = records.filter((row) => requiredTags.every((tag) => row.tags.includes(tag)));
      return { exit: 0, output: JSON.stringify(rows) };
    }
    if (args.includes('restore')) {
      const dest = args[args.indexOf('--target') + 1];
      mkdirSync(dest, { mode: 0o700 });
      cpSync(path.join(home, args[args.indexOf('restore') + 1]), path.join(dest, id), {
        recursive: true,
      });
    }
    return { exit: 0, output: 'fixture' };
  };
  const context = {
    root,
    serviceRoot,
    logRoot,
    registerFile,
    container,
    free: async () => true,
    status: async () => {
      throw new Error('Draft runtime must not be queried');
    },
  };
  const options = { context, id, state, approved: true, run };
  for (const archived of [false, true]) {
    if (archived) {
      mkdirSync(path.join(root, '.retired'), { mode: 0o700 });
      renameSync(path.join(root, id), path.join(root, '.retired', id));
    }
    const receipt = await backupPythonProject({ ...options, archived });
    assert.equal(existsSync(payload), false);
    const restored = await restoreProjectBackup({
      id,
      state,
      snapshot: receipt.snapshot,
      approved: true,
      run,
    });
    assert.equal(restored.verified, true);
    const folder = path.join(restored.restoredTo, id);
    const manifest = JSON.parse(readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    assert.equal(manifest.layout, archived ? 'archived' : 'active');
    assert.equal(manifest.releases.length, 2);
    const staged = new PythonProjectHost(path.join(folder, 'project'));
    assert.equal(staged.inspect(id).candidateRelease, second);
    assert.equal(staged.inspectRelease(id, second, container).preparation, 'not-prepared');
  }
});
