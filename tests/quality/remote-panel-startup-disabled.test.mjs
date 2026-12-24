import assert from 'node:assert/strict';
import test from 'node:test';
import { createRemotePanelPilotPlugin } from '../../apps/admin/plugins/remote-panel-pilot.ts';

test('when disabled the plugin registers no server hooks and opens no network listener', () => {
  const pilot = createRemotePanelPilotPlugin(false, {
    readVerifiedPolicy: async () => assert.fail('inactive pilot must not read provider policy'),
    start: async () => assert.fail('inactive pilot must not start a listener'),
  });
  assert.equal(pilot.isEnabled(), false);
  const noServerAccess = new Proxy(
    {},
    { get: () => assert.fail('inactive pilot must not access Vite server') },
  );
  pilot.observe(noServerAccess, 8787);
  pilot.bindPanelAuth({});
  assert.equal(pilot.isEnabled(), false);
});
