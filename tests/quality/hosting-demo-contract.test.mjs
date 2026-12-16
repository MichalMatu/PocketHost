import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { planChangedChecks } from '../../scripts/dev/changed-checks-policy.mjs';

const root = new URL('../fixtures/hosting-demo/', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

test('only known hosting demo assets map to their isolated contract test', () => {
  const relative = 'tests/fixtures/hosting-demo/';
  const checked = relative + 'pomodoro/index.html';
  const unexpected = relative + 'pomodoro/other.mjs';
  const plan = planChangedChecks([checked, unexpected]);
  assert.ok(
    plan.commands.some(
      ({ label, argv }) =>
        label === 'node tests' && argv.includes('tests/quality/hosting-demo-contract.test.mjs'),
    ),
  );
  assert.deepEqual(plan.review, ['Explicit impact review required: ' + unexpected]);
});

test('hosting demo pages contain valid inline scripts and no external script imports', () => {
  for (const file of ['pomodoro/index.html', 'koszyk/page.html', 'kostka/index.html']) {
    const source = read(file);
    assert.match(source, /<title>[^<]+<\/title>/);
    assert.doesNotMatch(source, /<script[^>]+\bsrc\s*=/i);
    const script = /<script>([\s\S]+)<\/script>/.exec(source);
    assert.ok(script, file);
    assert.doesNotThrow(() => new Script(script[1]));
  }
});

test('Node and Python demos require no package installation or extra data', () => {
  const manifest = JSON.parse(read('pomodoro/package.json'));
  const lock = JSON.parse(read('pomodoro/package-lock.json'));
  assert.equal(manifest.scripts.start, 'node server.mjs');
  assert.equal(manifest.dependencies, undefined);
  assert.deepEqual(Object.keys(lock.packages), ['']);
  assert.match(read('pomodoro/server.mjs'), /X-PocketHost-Ready/);
  assert.equal(
    read('koszyk/requirements.txt')
      .split('\n')
      .filter((line) => line.trim() && !line.trim().startsWith('#')).length,
    0,
  );
  assert.match(read('koszyk/server.py'), /\/health/);
});
