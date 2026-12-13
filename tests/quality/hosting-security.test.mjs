import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hostingOwnerAccess,
  hostingSecurityStatus,
  selectHostingAccessMode,
} from '../../src/modules/host/hosting-security.ts';
import { nodeOwnerAccess } from '../../src/modules/host/node-owner-access.ts';

const TOKEN = 'A'.repeat(40);
test('one hosting security policy preserves the existing runtime authorization contract', () => {
  assert.equal(nodeOwnerAccess, hostingOwnerAccess);
  assert.equal(hostingOwnerAccess('protected', TOKEN).authorized(TOKEN), true);
  assert.equal(hostingOwnerAccess('protected', TOKEN).authorized(undefined), false);
  assert.equal(hostingOwnerAccess('protected', '').authorized(TOKEN), false);
  assert.equal(hostingOwnerAccess('trusted-lan', '').authorized(undefined), true);
  assert.equal(hostingOwnerAccess('invalid', TOKEN).authorized(TOKEN), false);
});
test('security status distinguishes configured access, enabled runtimes, and a pending host selection', () => {
  const env = {
    POCKETHOST_NODE_ACCESS_MODE: 'protected',
    POCKETHOST_NODE_OWNER_TOKEN: TOKEN,
    POCKETHOST_ENABLE_OWNED_SITE_DEV: '1',
    POCKETHOST_ENABLE_NODE_HOSTING_DEV: '1',
    POCKETHOST_PYTHON_CONTAINER: 'pockethost-python',
  };
  const status = hostingSecurityStatus(TOKEN, false, env, 'trusted-lan');
  assert.deepEqual(status, {
    mode: 'protected',
    selectedMode: 'trusted-lan',
    policyValid: true,
    configured: true,
    authorized: true,
    nodeEnabled: true,
    pythonEnabled: true,
    localControl: false,
    restartRequired: true,
  });
  assert.equal(JSON.stringify(status).includes(TOKEN), false);
  assert.equal(hostingSecurityStatus(undefined, false, env, 'protected').authorized, false);
  assert.equal(
    hostingSecurityStatus(
      TOKEN,
      false,
      { ...env, POCKETHOST_NODE_ACCESS_MODE: 'invalid' },
      'protected',
    ).policyValid,
    false,
  );
  assert.equal(hostingSecurityStatus(TOKEN, false, env, 'invalid').policyValid, false);
  assert.throws(
    () => selectHostingAccessMode('invalid', 'trusted-lan'),
    /Local host policy selection required/,
  );
});
