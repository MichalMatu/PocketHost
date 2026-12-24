import assert from 'node:assert/strict';
import test from 'node:test';
import { panelEntryAccess } from '../../src/modules/host/panel-entry-policy.ts';

for (const localDevelopment of [false, true]) {
  test('remote always requires an owner session with LAN development ' + localDevelopment, () => {
    assert.equal(panelEntryAccess('verified-remote', localDevelopment, false), 'denied');
    assert.equal(panelEntryAccess('verified-remote', localDevelopment, true), 'owner-session');
  });

  test(
    'untrusted transport never gains management access with LAN development ' + localDevelopment,
    () => {
      assert.equal(panelEntryAccess('untrusted', localDevelopment, false), 'denied');
      assert.equal(panelEntryAccess('untrusted', localDevelopment, true), 'denied');
    },
  );
}

test('only on-device development access is optional; LAN always requires a session', () => {
  for (const development of [false, true]) {
    assert.equal(panelEntryAccess('trusted-lan', development, false), 'denied');
    assert.equal(panelEntryAccess('trusted-lan', development, true), 'owner-session');
  }
  assert.equal(panelEntryAccess('local-device', false, false), 'denied');
  assert.equal(panelEntryAccess('local-device', true, false), 'local-development');
  assert.equal(panelEntryAccess('local-device', true, true), 'owner-session');
});
