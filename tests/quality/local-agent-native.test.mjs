import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

test('bundled Local Agent isolated Python contracts', () => {
  // Node does not forward the outer executor's lease descriptors to this
  // synthetic child. Start a separate fixture with its own local leases.
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
  delete env.LOCAL_AGENT_LEASE_FDS;
  delete env.LOCAL_AGENT_LEASE_KEYS_DIGEST;
  delete env.LOCAL_AGENT_RESOURCE_LEASE_FDS;
  const result = spawnSync(
    'python3',
    ['-B', '-m', 'unittest', 'discover', '-s', 'native/local-agent/tests', '-p', 'test_*.py'],
    {
      encoding: 'utf8',
      timeout: 240000,
      maxBuffer: 1024 * 1024,
      env,
    },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, String(result.stdout) + String(result.stderr));
});
