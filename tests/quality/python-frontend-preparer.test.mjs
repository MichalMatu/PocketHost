import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { preparePythonFrontend } from '../../src/modules/host/python-frontend-preparer.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-frontend-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const frontend = path.join(root, 'source', 'frontend');
  mkdirSync(frontend, { recursive: true, mode: 0o700 });
  writeFileSync(path.join(frontend, 'package.json'), '{"scripts":{"build":"vite build"}}');
  writeFileSync(path.join(frontend, 'package-lock.json'), '{}');
  writeFileSync(path.join(root, 'source', 'server.py'), 'print("fixture")');
  const spec = {
    releaseRoot: root,
    frontendDirectory: 'frontend',
    reviewedBuildScript: 'vite build',
    reviewedCommands: { vite: 'vite' },
    verifyCandidate() {},
  };
  const install = async (workspace) => {
    assert.notEqual(workspace, frontend);
    const pkg = path.join(workspace, 'node_modules', 'vite');
    mkdirSync(pkg, { recursive: true });
    writeFileSync(path.join(pkg, 'package.json'), '{"name":"vite","bin":{"vite":"cli.js"}}');
    writeFileSync(path.join(pkg, 'cli.js'), 'console.log("fixture")');
  };
  const build = async (workspace) => {
    assert.match(readFileSync(path.join(workspace, 'node_modules/.bin/vite'), 'utf8'), /cli\.js/);
    mkdirSync(path.join(workspace, 'dist'));
    writeFileSync(path.join(workspace, 'dist', 'index.html'), '<h1>Built</h1>');
  };
  return { root, frontend, spec, install, build };
}

test('reuses reviewed npm commands and publishes only frontend output', async (t) => {
  const { root, frontend, spec, install, build } = fixture(t);
  const proof = await preparePythonFrontend(spec, install, build);
  assert.equal(proof.entries, 1);
  assert.equal(readFileSync(path.join(frontend, 'dist/index.html'), 'utf8'), '<h1>Built</h1>');
  assert.equal(existsSync(path.join(frontend, 'node_modules')), false);
  assert.deepEqual(
    JSON.parse(readFileSync(path.join(root, '.python-frontend-prepared.json'))),
    proof,
  );
  await assert.rejects(preparePythonFrontend(spec, install, build), /reconciliation/);
});

test('rejects changed build script and path traversal before running npm', async (t) => {
  const { spec, root } = fixture(t);
  const unexpected = async () => {
    throw Error('unexpected npm');
  };
  await assert.rejects(
    preparePythonFrontend({ ...spec, reviewedBuildScript: 'other' }, unexpected),
    /differs from reviewed/,
  );
  await assert.rejects(
    preparePythonFrontend({ ...spec, frontendDirectory: '../outside' }, unexpected),
    /Invalid reviewed frontend/,
  );
  assert.equal(existsSync(path.join(root, '.python-frontend-build')), false);
});

test('failed build or altered manifest does not publish a preparation receipt', async (t) => {
  const { root, frontend, spec, install } = fixture(t);
  await assert.rejects(
    preparePythonFrontend(spec, install, async (workspace) => {
      writeFileSync(path.join(workspace, 'package-lock.json'), '{"changed":true}');
    }),
    /inputs changed/,
  );
  assert.equal(existsSync(path.join(frontend, 'dist')), false);
  assert.equal(existsSync(path.join(root, '.python-frontend-prepared.json')), false);
});

test('rejects unsafe build artifact without publishing dist', async (t) => {
  const { root, frontend, spec, install } = fixture(t);
  await assert.rejects(
    preparePythonFrontend(spec, install, async (workspace) => {
      mkdirSync(path.join(workspace, 'dist'));
      symlinkSync(path.join(workspace, 'package.json'), path.join(workspace, 'dist/index.html'));
    }),
    /Unsafe Node build artifact/,
  );
  assert.equal(existsSync(path.join(frontend, 'dist')), false);
  assert.equal(existsSync(path.join(root, '.python-frontend-prepared.json')), false);
});
