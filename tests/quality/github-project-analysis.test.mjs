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

test('root Python entrypoint or pyproject suggests reviewed configuration without requiring requirements.txt', () => {
  for (const marker of ['server.py', 'app.py', 'main.py', 'pyproject.toml', 'requirements.txt']) {
    const result = analyzeProjectManifest([marker], null);
    assert.equal(result.type, 'python');
    assert.deepEqual(result.blockers, ['unsupported-project-type']);
  }
  assert.equal(analyzeProjectManifest(['arbitrary.py'], null).type, 'unknown');
  assert.equal(analyzeProjectManifest(['index.html', 'app.py'], null).type, 'static');
  assert.equal(analyzeProjectManifest(['package.json', 'app.py'], {}).type, 'node');
});

test('Node detection binds the reviewed direct start to a present root file, not a particular filename', () => {
  const markers = ['package.json', 'package-lock.json', 'server.js'];
  const manifest = (start) => ({ name: 'direct', scripts: { start } });
  assert.deepEqual(analyzeProjectManifest(markers, manifest('node server.js')).blockers, []);
  for (const invalid of [
    'node missing.js',
    'node ../server.js',
    'node server.js --flag',
    'npm run start',
  ]) {
    assert.ok(
      analyzeProjectManifest(markers, manifest(invalid)).blockers.includes(
        'pockethost-entrypoint-required',
      ),
    );
  }
  assert.ok(
    analyzeProjectManifest(markers.slice(0, 2), manifest('node server.js')).blockers.includes(
      'pockethost-entrypoint-required',
    ),
  );
});
