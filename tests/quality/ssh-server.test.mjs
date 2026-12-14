import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSshSettings, sshServerConfig } from '../../src/modules/host/ssh-server.ts';

test('SSH server settings accept only assigned private IPv4 addresses and unprivileged ports', () => {
  const addresses = ['192.168.0.16', '8.8.8.8'];
  assert.deepEqual(parseSshSettings({ address: addresses[0], port: 8022 }, addresses), { address: addresses[0], port: 8022 });
  for (const input of [{ address: '0.0.0.0', port: 8022 }, { address: addresses[1], port: 8022 },
    { address: '192.168.0.99', port: 8022 }, { address: addresses[0], port: 22 },
    { address: addresses[0], port: 65536 }, { address: addresses[0], port: '8022' },
    { address: addresses[0], port: 8022, command: 'anything' }]) {
    assert.throws(() => parseSshSettings(input, addresses));
  }
});
test('dedicated SSH config uses existing public-key authorization and refuses passwords', () => {
  const config = sshServerConfig({address: '192.168.0.16', port: 8022}, '/home/.ssh/authorized_keys',
    '/etc/ssh/ssh_host_ed25519_key', '/owned/sshd.pid');
  assert.match(config, /^ListenAddress 192\.168\.0\.16$/m);
  assert.match(config, /^AuthenticationMethods publickey$/m);
  assert.match(config, /^PasswordAuthentication no$/m);
  assert.match(config, /^KbdInteractiveAuthentication no$/m);
  assert.match(config, /^AuthorizedKeysFile \/home\/\.ssh\/authorized_keys$/m);
  assert.throws(() => sshServerConfig({address: '192.168.0.16', port: 8022}, '/home/key\nPort 22', '/hostkey', '/pid'));
});
