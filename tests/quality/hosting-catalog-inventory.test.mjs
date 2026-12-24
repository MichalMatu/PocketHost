import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { hostingCatalogReadFailure } from '../../src/modules/host/hosting-catalog-inventory.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { HOSTING_INSTALLED_LIMIT } from '../../src/shared/hosting-capacity.ts';
import { AtomicReplacementDurabilityError } from '../../src/modules/host/atomic-replacement.ts';
import { nodeProjectRefusal } from '../../src/modules/host/node-project-http-body.ts';

test('partial read-only inventory identifies corrupt entries without inventing authority, draft count stays exact', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-catalog-inventory-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [kind, Host, marker] of [
    ['node', NodeProjectHost, '.pockethost-node.json'],
    ['python', PythonProjectHost, '.pockethost-python.json'],
    ['static', SiteFleetHost, '.pockethost-site.json'],
  ]) {
    const folder = path.join(root, kind);
    const host = kind === 'static' ? new Host(folder, 28000) : new Host(folder);
    const bad = await host.create(kind + ' corrupt');
    const good = await host.create(kind + ' valid');
    const corrupt = path.join(folder, bad.id, marker);
    const neighbor = path.join(folder, good.id, marker);
    const before = fs.readFileSync(neighbor);
    fs.writeFileSync(corrupt, '{invalid', { mode: 0o600 });
    assert.throws(() => host.list());
    const partial = host.catalogInventory();
    assert.equal(partial.installedCount, 2);
    assert.deepEqual(
      partial.items.map((row) => row.id),
      [good.id],
    );
    assert.deepEqual(partial.unavailable, [{ id: bad.id, reason: 'metadata-unverified' }]);
    const diagnostic = hostingCatalogReadFailure('catalog-unavailable', () =>
      host.catalogInventory(),
    );
    assert.deepEqual(diagnostic, {
      error: 'hosting-catalog-incomplete',
      inventory: {
        installedCount: 2,
        metadataVerifiedCount: 1,
        unavailable: [{ id: bad.id, reason: 'metadata-unverified' }],
      },
    });
    if (kind === 'static') {
      await assert.rejects(() => host.create('Another Static'), /unverified port reservation/);
      assert.equal(host.catalogInventory().installedCount, 2);
    } else {
      const created = host.create('Another draft');
      assert.equal(host.catalogInventory().installedCount, 3);
      assert.ok(host.catalogInventory().items.some((row) => row.id === created.id));
      for (let i = 3; i < HOSTING_INSTALLED_LIMIT; i++)
        fs.mkdirSync(path.join(folder, kind + '-' + i.toString(16).padStart(32, '0')), {
          mode: 0o700,
        });
      assert.equal(host.catalogInventory().installedCount, HOSTING_INSTALLED_LIMIT);
      assert.throws(() => host.create('Over budget'), /limit reached/);
    }
    assert.ok(fs.readFileSync(neighbor).equals(before));
    assert.equal(fs.readFileSync(corrupt, 'utf8'), '{invalid');
    assert.throws(() => host.inspect(bad.id));
  }
});

test('visible-but-unconfirmed durability is not an ordinary refused Node mutation', () => {
  assert.equal(
    nodeProjectRefusal(new AtomicReplacementDurabilityError(new Error('fixture')), true, false),
    'node-project-durability-unverified',
  );
  assert.equal(
    nodeProjectRefusal(new Error('fixture'), true, false),
    'node-project-operation-refused',
  );
});

test('catalog failure never reports a partial success or guesses unavailable metadata', () => {
  assert.deepEqual(hostingCatalogReadFailure('unavailable'), { error: 'unavailable' });
  assert.deepEqual(
    hostingCatalogReadFailure('unavailable', () => {
      throw Error('private fixture path');
    }),
    { error: 'unavailable' },
  );
  assert.deepEqual(
    hostingCatalogReadFailure('unavailable', () => ({
      items: [{ id: 'verified' }],
      unavailable: [],
      installedCount: 1,
    })),
    { error: 'unavailable' },
  );
});
