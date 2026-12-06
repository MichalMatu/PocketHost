import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseNodeRuntimeConfig } from '../../src/shared/node-runtime-config.ts';
import { resolveNodeRuntimeEnvironment } from '../../src/modules/host/node-runtime-environment.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeProjectDataScope } from '../../src/modules/host/node-project-data-scope.ts';

test('runtime settings default to the existing clean environment and reject reserved or secret keys', () => {
  assert.deepEqual(parseNodeRuntimeConfig({}), { environment: {}, persistentData: false });
  for (const key of ['PORT', 'NODE_OPTIONS', 'APP_TOKEN', 'APP_PASSWORD', 'APP_PRIVATE_KEY']) {
    assert.throws(
      () => parseNodeRuntimeConfig({ pockethostRuntime: { environment: { [key]: 'fixture' } } }),
      /non-secret/,
    );
  }
  assert.throws(
    () => parseNodeRuntimeConfig({ pockethostRuntime: { persistentData: '/tmp' } }),
    /configuration/,
  );
});

test('release settings require verified persistent storage only when explicitly selected', (t) => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'ph-runtime-environment-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'projects');
  const dataRoot = path.join(temp, 'data');
  const project = new NodeProjectHost(root).create('Runtime environment fixture');
  const manifest = JSON.stringify({
    pockethostRuntime: { environment: { APP_LABEL: 'sample' }, persistentData: true },
  });
  assert.deepEqual(resolveNodeRuntimeEnvironment(root, project.id, '{}', dataRoot), {});
  assert.throws(
    () => resolveNodeRuntimeEnvironment(root, project.id, manifest, dataRoot),
    /Prepare private/,
  );
  new NodeProjectDataScope(root, dataRoot).provision(project.id, true);
  assert.deepEqual(resolveNodeRuntimeEnvironment(root, project.id, manifest, dataRoot), {
    APP_LABEL: 'sample',
    POCKETHOST_DATA_DIR: path.join(dataRoot, project.id),
  });
});
