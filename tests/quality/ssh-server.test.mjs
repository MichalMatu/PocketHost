import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { observeRunitProcess } from '../../src/modules/host/termux-runit-process.ts';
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


test('owned runit process observation accepts normally-down running services without weakening PID checks', (t) => {
  const root = '/fixture/services';
  const unit = root + '/pockethost-ssh';
  let suffix = ', normally down';
  let pid = process.pid;
  let calls = 0;
  const mock = t.mock.method(childProcess, 'spawnSync', (_command, args) => {
    assert.deepEqual(args, ['status', unit]);
    calls++;
    return { status: 0, stdout: 'run: ' + unit + ': (pid ' + pid + ') 203s' + suffix + '\n' };
  });
  syncBuiltinESMExports();
  try {
    const observation = observeRunitProcess(root, 'pockethost-ssh', 'running');
    assert.equal(observation.status, 'observed');
    assert.equal(observation.pid, process.pid);
    assert.match(observation.startTicks, /^[1-9][0-9]*$/);
    assert.equal(calls, 2);
    for (const ending of ['', '\r', '; run: log: (pid 42) 15s']) {
      suffix = ending;
      const enabled = observeRunitProcess(root, 'pockethost-ssh', 'running');
      assert.equal(enabled.status, 'observed');
      assert.equal(enabled.pid, process.pid);
      assert.equal(enabled.startTicks, observation.startTicks);
    }
    suffix = 'invalid';
    assert.equal(observeRunitProcess(root, 'pockethost-ssh', 'running').status, 'unverified');
    suffix = ', normally down';
    pid = 1;
    assert.equal(observeRunitProcess(root, 'pockethost-ssh', 'running').status, 'unverified');
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
});
