import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { scripts } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
);

function leaves(name, ancestors = []) {
  assert.ok(!ancestors.includes(name), 'Cyclic npm script: ' + name);
  assert.equal(typeof scripts[name], 'string', 'Missing npm script: ' + name);
  return scripts[name].split(' && ').flatMap((step) => {
    const alias = /^npm (?:run ([\w:-]+)|(test))$/.exec(step);
    const child = alias?.[1] ?? alias?.[2];
    return child ? leaves(child, [...ancestors, name]) : [step];
  });
}

function nodeSuites(name) {
  return leaves(name).filter((step) => step.startsWith('node --test '));
}

test('standalone checks run Node tests once without imposing coverage', () => {
  for (const name of ['check:foundation', 'check']) {
    assert.deepEqual(nodeSuites(name), [scripts.test]);
    assert.ok(!scripts.test.includes('--experimental-test-coverage'));
  }
});

test('full QA replaces plain Node tests with the existing coverage gate', () => {
  for (const name of ['check:all', 'dev:full']) {
    const steps = leaves(name);
    assert.deepEqual(nodeSuites(name), [scripts['test:coverage:gate']]);
    assert.equal(new Set(steps).size, steps.length);
    for (const step of leaves('check').filter((step) => step !== scripts.test)) {
      assert.ok(steps.includes(step), 'Missing check: ' + step);
    }
    for (const option of [
      '--experimental-test-coverage',
      '--test-coverage-lines=75',
      '--test-coverage-branches=78',
      '--test-coverage-functions=78',
      'tests/quality/*.test.mjs',
    ]) {
      assert.ok(scripts['test:coverage:gate'].includes(option), 'Missing coverage: ' + option);
    }
  }
});
