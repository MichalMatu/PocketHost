import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { nodeOwnerAccess } from '../../src/modules/host/node-owner-access.ts';

const TOKEN = 'A'.repeat(40);

test('owner token is optional only for explicit trusted LAN; invalid policy fails closed', () => {
  assert.equal(nodeOwnerAccess(undefined, '').authorized(undefined), false);
  assert.equal(nodeOwnerAccess('protected', TOKEN).authorized(undefined), false);
  assert.equal(nodeOwnerAccess('protected', TOKEN).authorized('B'.repeat(40)), false);
  assert.equal(nodeOwnerAccess('protected', TOKEN).authorized(TOKEN), true);
  assert.equal(nodeOwnerAccess('trusted-lan', '').authorized(undefined), true);
  assert.equal(nodeOwnerAccess('invalid', TOKEN).authorized(TOKEN), false);
  assert.equal(spawnSync('sh', ['-n', 'ops/termux/panel-service.sh']).status, 0);
  const launcher = readFileSync('ops/termux/panel-service.sh', 'utf8');
  assert.match(launcher, /export POCKETHOST_ENABLE_NODE_PUBLIC_DEV=0/);
  const trusted = launcher.split('trusted-lan)')[1].split(';;')[0];
  assert.match(trusted, /export POCKETHOST_ENABLE_NODE_PUBLIC_DEV=1/);
  assert.equal(launcher.match(/POCKETHOST_ENABLE_NODE_PUBLIC_DEV=1/g).length, 1);
});
