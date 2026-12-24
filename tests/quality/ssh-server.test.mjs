import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { observeRunitProcess } from '../../src/modules/host/termux-runit-process.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SshServerHost,
  parseSshSettings,
  sshServerConfig,
  parseSshPublicKey,
  editSshPublicKeys,
  observePlainAuthorizedKey,
} from '../../src/modules/host/ssh-server.ts';

test('SSH server settings accept only assigned private IPv4 addresses and unprivileged ports', () => {
  const addresses = ['192.168.0.16', '8.8.8.8'];
  assert.deepEqual(parseSshSettings({ address: addresses[0], port: 8022 }, addresses), {
    address: addresses[0],
    port: 8022,
  });
  for (const input of [
    { address: '0.0.0.0', port: 8022 },
    { address: addresses[1], port: 8022 },
    { address: '192.168.0.99', port: 8022 },
    { address: addresses[0], port: 22 },
    { address: addresses[0], port: 65536 },
    { address: addresses[0], port: '8022' },
    { address: addresses[0], port: 8022, command: 'anything' },
  ]) {
    assert.throws(() => parseSshSettings(input, addresses));
  }
});
test('dedicated SSH config uses existing public-key authorization and refuses passwords', () => {
  const config = sshServerConfig(
    { address: '192.168.0.16', port: 8022 },
    '/home/.ssh/authorized_keys',
    '/etc/ssh/ssh_host_ed25519_key',
    '/owned/sshd.pid',
  );
  assert.match(config, /^ListenAddress 192\.168\.0\.16$/m);
  assert.match(config, /^AuthenticationMethods publickey$/m);
  assert.match(config, /^PasswordAuthentication no$/m);
  assert.match(config, /^KbdInteractiveAuthentication no$/m);
  assert.match(config, /^AuthorizedKeysFile \/home\/\.ssh\/authorized_keys$/m);
  assert.throws(() =>
    sshServerConfig(
      { address: '192.168.0.16', port: 8022 },
      '/home/key\nPort 22',
      '/hostkey',
      '/pid',
    ),
  );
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

test('managed Ed25519 keys use canonical public blobs, unique fingerprints and retain the last active key', () => {
  const blob = Buffer.alloc(51, 7);
  blob.writeUInt32BE(11, 0);
  blob.write('ssh-ed25519', 4);
  blob.writeUInt32BE(32, 15);
  const line = 'ssh-ed25519 ' + blob.toString('base64') + ' fixture';
  const first = parseSshPublicKey(line);
  assert.match(first.fingerprint, /^SHA256:[A-Za-z0-9+/]{43}$/);
  assert.equal(first.label, 'fixture');
  assert.equal(parseSshPublicKey(line.replace('fixture', 'other')).fingerprint, first.fingerprint);
  const keys = editSshPublicKeys([], 'key-add', line, 'shared');
  assert.throws(() => editSshPublicKeys(keys, 'key-add', line, 'shared'));
  assert.throws(() => editSshPublicKeys(keys, 'key-remove', first.fingerprint, 'managed'));
  assert.deepEqual(editSshPublicKeys(keys, 'key-remove', first.fingerprint, 'shared'), []);
  for (const invalid of [
    'command="sh" ' + line,
    line + '\n' + line,
    '-----BEGIN OPENSSH PRIVATE KEY-----',
    'ssh-ed25519 AAAA',
    'ssh-rsa ' + blob.toString('base64'),
  ])
    assert.throws(() => parseSshPublicKey(invalid));
});

test('SSH startup waits for a verified open listener and classifies a persistently closed port', async () => {
  const wait = SshServerHost.prototype.waitForState;
  let reads = 0;
  const delayed = {
    inspect: async () => ({ state: 'running', listener: ++reads === 2 ? 'open' : 'closed' }),
  };
  assert.deepEqual(await wait.call(delayed, 'running'), { state: 'running', listener: 'open' });
  assert.equal(reads, 2);

  let closedReads = 0;
  const closed = {
    inspect: async () => {
      closedReads++;
      return { state: 'running', listener: 'closed' };
    },
  };
  await assert.rejects(() => wait.call(closed, 'running'), {
    message: 'SSH listener did not open',
  });
  assert.equal(closedReads, 8);
});

test('enabling SSH autostart refuses an unreachable or changed listener before mutation', async () => {
  const settings = { address: '192.168.0.16', port: 8023, keyMode: 'shared' };
  for (const observed of [
    { ...settings, state: 'running', listener: 'closed' },
    { ...settings, state: 'running', listener: 'unverified' },
    { ...settings, state: 'stopped', listener: 'open' },
    { ...settings, port: 8022, state: 'running', listener: 'open' },
  ]) {
    const host = {
      verify: () => settings,
      state: () => 'running',
      inspect: async () => observed,
      admin: { apply: () => assert.fail('must not change autostart') },
    };
    await assert.rejects(() => SshServerHost.prototype.apply.call(host, 'enable'), {
      message: 'SSH listener did not open',
    });
  }
});

test('read-only key observation matches plain public keys without treating unknown formats as absent', () => {
  const blob = Buffer.alloc(51, 7);
  blob.writeUInt32BE(11, 0);
  blob.write('ssh-ed25519', 4);
  blob.writeUInt32BE(32, 15);
  const line = 'ssh-ed25519 ' + blob.toString('base64') + ' fixture';
  const fingerprint = parseSshPublicKey(line).fingerprint;
  const other = 'SHA256:' + 'A'.repeat(43);
  assert.equal(observePlainAuthorizedKey('# key list\n' + line + '\n', fingerprint), 'present');
  assert.equal(observePlainAuthorizedKey(line + '\n', other), 'missing');
  assert.equal(observePlainAuthorizedKey('restrict ' + line, fingerprint), 'unverified');
  assert.equal(observePlainAuthorizedKey('restrict ' + line + '\n' + line, fingerprint), 'present');
  assert.throws(() => observePlainAuthorizedKey(line, 'private-key-text'));
});
