import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');

test('legacy Demo screen, adapter and runtime are removed', () => {
  for (const file of [
    'apps/admin/plugins/owned-demo-api.ts',
    'apps/admin/src/app/owned-site/page.tsx',
    'apps/admin/src/lib/owned-project-schema.ts',
    'apps/admin/src/lib/owned-site-schema.ts',
    'src/modules/host/owned-site-host.ts',
    'src/modules/host/owned-site-server.mjs',
    'src/modules/runtime/owned-site-runtime.ts',
    'src/shared/owned-site.ts',
  ])
    assert.equal(existsSync(new URL('../../' + file, import.meta.url)), false, file);
  assert.doesNotMatch(read('apps/admin/vite.config.ts'), /ownedDemoApi/);
  assert.doesNotMatch(read('apps/admin/src/config/routes.tsx'), /path: "\/owned-site"/);
  assert.doesNotMatch(read('src/modules/host/lan-gateway.mjs'), /18787/);
});

test('Static and Node Hosting retain their independent registration and shared DEV flag', () => {
  const vite = read('apps/admin/vite.config.ts');
  assert.match(vite, /ownedSiteFleetApi\(\)/);
  assert.match(vite, /nodeProjectApi\(\)/);
  for (const file of [
    'apps/admin/plugins/site-fleet-api.ts',
    'apps/admin/plugins/node-project-api.ts',
    'ops/termux/panel-service.sh',
  ])
    assert.match(read(file), /POCKETHOST_ENABLE_OWNED_SITE_DEV/);
  assert.match(read('src/modules/host/lan-gateway.mjs'), /const SITE_PORT = 18879;/);
});
