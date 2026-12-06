import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeProjectManifest } from '../../src/modules/host/github-project-analysis.ts';

test('analysis identifies Node manifest requirements without claiming execution readiness', () => {
  const result = analyzeProjectManifest(
    ['package.json', 'package-lock.json', 'server.mjs', '.env.example'],
    {
      name: 'example',
      engines: { node: '>=24' },
      scripts: { start: 'node server.mjs', build: 'vite build' },
      dependencies: { fastify: '5.6.2' },
      devDependencies: { vite: '7.0.0' },
    },
  );
  assert.equal(result.type, 'node');
  assert.equal(result.packageManager, 'npm');
  assert.equal(result.nodeEngine, '>=24');
  assert.equal(result.build, 'vite build');
  assert.deepEqual(result.blockers, []);
  assert.equal(result.environmentExample, true);
  assert.equal(result.requirements.length, 2);
});

test('analysis distinguishes static, unsupported Python and conflicting lockfiles', () => {
  assert.equal(analyzeProjectManifest(['index.html'], null).type, 'static');
  assert.deepEqual(analyzeProjectManifest(['requirements.txt'], null).blockers, [
    'unsupported-project-type',
  ]);
  const result = analyzeProjectManifest(
    ['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'server.mjs'],
    { scripts: { start: 'node server.mjs' } },
  );
  assert.equal(result.packageManager, 'ambiguous');
  assert.deepEqual(result.blockers, ['npm-lockfile-required']);
});

test('analysis refuses malformed manifests and invalid dependency declarations', () => {
  assert.throws(() => analyzeProjectManifest(['package.json'], null));
  assert.throws(() => analyzeProjectManifest(['package.json'], { dependencies: { a: {} } }));
  assert.throws(() => analyzeProjectManifest(['package.json'], { scripts: { start: true } }));
});
