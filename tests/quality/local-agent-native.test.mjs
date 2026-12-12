import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

test('bundled Local Agent isolated Python contracts', () => {
  const result = spawnSync(
    'python3',
    ['-B', '-m', 'unittest', 'discover', '-s', 'native/local-agent/tests', '-p', 'test_*.py'],
    {
      encoding: 'utf8',
      timeout: 240000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, String(result.stdout) + String(result.stderr));
});
