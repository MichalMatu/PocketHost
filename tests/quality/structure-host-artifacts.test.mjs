import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateStructure } from '../../scripts/quality/check-structure.mjs';

test('structure admits the existing Node LAN adapter but rejects arbitrary host scripts', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ph-structure-host-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const host = path.join(root, 'src/modules/host');
  mkdirSync(host, { recursive: true });
  mkdirSync(path.join(root, 'docs/modules'), { recursive: true });
  writeFileSync(path.join(host, 'AGENTS.md'), '');
  writeFileSync(path.join(root, 'docs/modules/host.md'), '');
  writeFileSync(
    path.join(root, 'project.structure.json'),
    JSON.stringify({
      modules: ['host'],
      rootDirectories: ['src', 'docs'],
      requiredFiles: ['project.structure.json'],
      documentationDirectories: ['docs/modules'],
    }),
  );
  writeFileSync(path.join(host, 'node-lan-origin.mjs'), '');
  for (const name of ['site-fleet-proxy', 'public-static-origin', 'public-node-origin']) {
    writeFileSync(path.join(host, name + '.d.mts'), '');
  }
  assert.deepEqual(validateStructure(root), []);
  writeFileSync(path.join(host, 'node-lan-origin-other.mjs'), '');
  assert.deepEqual(validateStructure(root), [
    'Unsupported source artifact: src/modules/host/node-lan-origin-other.mjs',
  ]);
});

test('structure allows only the reviewed shared root HTTP fixture, not arbitrary executable helpers', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ph-structure-root-fixture-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const quality = path.join(root, 'tests/quality');
  mkdirSync(quality, { recursive: true });
  writeFileSync(
    path.join(root, 'project.structure.json'),
    JSON.stringify({
      modules: [],
      rootDirectories: ['tests'],
      requiredFiles: ['project.structure.json'],
      documentationDirectories: [],
    }),
  );
  writeFileSync(
    path.join(quality, 'python-project-http-fixture.mjs'),
    'export const fixture = null;',
  );
  assert.deepEqual(validateStructure(root), []);
  writeFileSync(path.join(quality, 'unknown-fixture.mjs'), '');
  assert.deepEqual(validateStructure(root), [
    'Unexpected test artifact: tests/quality/unknown-fixture.mjs',
  ]);
});
