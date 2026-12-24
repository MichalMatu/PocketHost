import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeNodeDependencies,
  parseNodeDirectEntrypoint,
} from '../../src/shared/node-dependency-plan.ts';
import { planNodeDependencies } from '../../src/modules/packages/node-dependency-plan.ts';

function fixture() {
  return {
    pkg: {
      name: 'owned-node-demo',
      version: '1.0.0',
      scripts: { start: 'node server.mjs', build: 'node scripts/build.mjs' },
      dependencies: { express: '^5.0.0' },
    },
    lock: {
      name: 'owned-node-demo',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: {
        '': {
          name: 'owned-node-demo',
          version: '1.0.0',
          dependencies: { express: '^5.0.0' },
        },
      },
    },
  };
}

test('M2 node npm plan is review-only with fixed argv and zero host execution', () => {
  const { pkg, lock } = fixture();
  const plan = planNodeDependencies(pkg, lock);
  assert.equal(plan.status, 'review-required');
  assert.equal(plan.dependencyCount, 1);
  assert.deepEqual(plan.commands.install, ['npm', 'ci']);
  assert.deepEqual(plan.commands.build, ['npm', 'run', 'build']);
  assert.deepEqual(plan.commands.start, ['npm', 'start']);
  assert.equal(JSON.stringify(plan).includes('server.mjs'), false);
});

test('M2 refuses missing lockfile, stale lock identity and mismatched dependency roots', () => {
  const { pkg, lock } = fixture();
  assert.throws(() => planNodeDependencies(pkg, {}), /lockfile/);
  assert.throws(() => planNodeDependencies(pkg, { ...lock, version: '2.0.0' }), /identity/);
  assert.throws(
    () =>
      planNodeDependencies(pkg, {
        ...lock,
        packages: { '': { ...lock.packages[''], dependencies: { express: '^4.0.0' } } },
      }),
    /disagrees/,
  );
});

test('M2 refuses missing start, unsupported manager, invalid dependency declarations', () => {
  const { pkg, lock } = fixture();
  assert.throws(() => planNodeDependencies({ ...pkg, scripts: {} }, lock), /start script/);
  assert.throws(() => planNodeDependencies({ ...pkg, packageManager: 'pnpm@10.0.0' }, lock), /npm/);
  assert.throws(
    () =>
      planNodeDependencies(
        {
          ...pkg,
          dependencies: { 'bad/name!': 'latest' },
        },
        lock,
      ),
    /Invalid dependency/,
  );
});

test('M2 supports no-build one-package Node apps without inferring live ownership', () => {
  const { pkg, lock } = fixture();
  const plan = planNodeDependencies({ ...pkg, scripts: { start: 'node server.mjs' } }, lock);
  assert.equal(plan.commands.build, null);
  assert.equal(plan.packageName, 'owned-node-demo');
  assert.equal(Object.hasOwn(plan, 'service'), false);
});

test('M2 lock review detects missing direct packages and forbids unproven package sources', () => {
  const { pkg, lock } = fixture();
  const plan = planNodeDependencies(pkg, lock);
  assert.deepEqual(plan.lockReview.missingDirectEntries, ['express']);
  assert.equal(plan.lockReview.lockedPackages, 0);
  const resolved = planNodeDependencies(pkg, {
    ...lock,
    packages: {
      ...lock.packages,
      'node_modules/express': {
        version: '5.0.0',
        resolved: 'https://registry.npmjs.org/express/-/express-5.0.0.tgz',
        integrity: 'sha512-AAAA',
      },
    },
  });
  assert.deepEqual(resolved.lockReview.missingDirectEntries, []);
  assert.deepEqual(resolved.lockReview.unreviewedSources, []);
  const suspect = planNodeDependencies(pkg, {
    ...lock,
    packages: {
      ...lock.packages,
      'node_modules/express': {
        resolved: 'file:../../foreign',
        integrity: 'sha512-AAAA',
        hasInstallScript: true,
      },
    },
  });
  assert.deepEqual(suspect.lockReview.unreviewedSources, ['node_modules/express']);
  assert.deepEqual(suspect.lockReview.installScripts, ['node_modules/express']);
});
test('M2 lock review flags path tricks and unsupported engine declarations', () => {
  const { pkg, lock } = fixture();
  const unsafe = planNodeDependencies(pkg, {
    ...lock,
    packages: { ...lock.packages, '../outsider': { version: '1.0.0' } },
  });
  assert.deepEqual(unsafe.lockReview.unreviewedSources, ['../outsider']);
  assert.throws(
    () => planNodeDependencies({ ...pkg, engines: { node: '^22' } }, lock),
    /engine range/,
  );
});

test('direct dependency rows distinguish declared and locked versions without inferring installation', () => {
  const { pkg, lock } = fixture();
  pkg.devDependencies = { '@scope/tool': '2.0.0' };
  pkg.optionalDependencies = { extra: '^3.0.0' };
  Object.assign(lock.packages[''], {
    devDependencies: pkg.devDependencies,
    optionalDependencies: pkg.optionalDependencies,
  });
  lock.packages['node_modules/express'] = { version: '5.1.0' };
  lock.packages['node_modules/extra'] = { version: '3.2.1' };
  lock.packages['node_modules/express/node_modules/nested'] = { version: '1.0.0' };
  assert.deepEqual(describeNodeDependencies(pkg, lock), [
    { name: 'express', kind: 'production', declared: '^5.0.0', locked: '5.1.0' },
    { name: '@scope/tool', kind: 'development', declared: '2.0.0', locked: null },
    { name: 'extra', kind: 'optional', declared: '^3.0.0', locked: '3.2.1' },
  ]);
});

test('direct Node launch review accepts ordinary root entrypoint names without executing anything', () => {
  for (const entry of ['server.mjs', 'server.js', 'index.js', 'app.cjs', 'worker_2.js']) {
    assert.equal(parseNodeDirectEntrypoint('node ' + entry), entry);
  }
  for (const script of [
    undefined,
    null,
    {},
    'npm start',
    'node',
    'node server.js --port 80',
    'node --require x server.js',
    'node ./server.js',
    'node ../server.js',
    'node /tmp/server.js',
    'node src/server.js',
    'node .server.js',
    'node -server.js',
    'node server.js; whoami',
    'node server.js && echo ok',
    'node "server.js"',
    'node $ENTRY',
    'NODE_ENV=prod node server.js',
    'node server.js\n',
    'node  server.js',
    'node\tserver.js',
    'node server.ts',
  ]) {
    assert.equal(parseNodeDirectEntrypoint(script), null, String(script));
  }
});
