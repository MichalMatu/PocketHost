import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  existsSync,
  writeFileSync,
  symlinkSync,
  truncateSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import {
  NodeDependencyPreparer,
  verifyCopiedNodePackages,
} from '../../src/modules/host/node-dependency-preparer.ts';

const cleanSource = {
  packageJson: {
    name: 'owned-dependency-test',
    version: '1.0.0',
    scripts: { start: 'node server.mjs' },
    dependencies: { 'is-odd': '3.0.1' },
  },
  packageLock: {
    name: 'owned-dependency-test',
    version: '1.0.0',
    lockfileVersion: 3,
    packages: {
      '': {
        name: 'owned-dependency-test',
        version: '1.0.0',
        dependencies: { 'is-odd': '3.0.1' },
      },
      'node_modules/is-odd': {
        version: '3.0.1',
        resolved: 'https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz',
        integrity: 'sha512-' + 'A'.repeat(86) + '==',
      },
    },
  },
  serverSource: "console.log('never executed during installation')",
};

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'pockethost-dep-'));
  const root = path.join(home, 'projects');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projects = new NodeProjectHost(root);
  const project = projects.create('Dependency fixture');
  const release = projects.stage(project.id, cleanSource).project.candidateRelease;
  return { root, projects, project, release };
}

test('isolated, manually approved npm preparation uses fixed safe argv and never starts a service', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const executed = [];
  const execute = async (dir, args) => {
    executed.push({ dir, args: [...args] });
    assert.ok(dir.startsWith(path.join(root, project.id) + path.sep));
    assert.equal(
      readFileSync(path.join(dir, 'package.json'), 'utf8'),
      JSON.stringify(cleanSource.packageJson),
    );
    mkdirSync(path.join(dir, 'node_modules'), { mode: 0o700 });
    writeFileSync(path.join(dir, 'node_modules', 'index.js'), 'export default 1');
  };
  const host = new NodeDependencyPreparer(projects, root, () => false, execute);
  const result = await host.prepare(project.id, release, true);
  assert.deepEqual(result, { release, dependencyCount: 1, prepared: true });
  assert.equal(executed.length, 1);
  assert.deepEqual(executed[0].args, [
    'ci',
    '--ignore-scripts',
    '--no-bin-links',
    '--no-audit',
    '--no-fund',
    '--omit=dev',
  ]);
  const candidate = projects.release(project.id, release).folder;
  assert.equal(
    readFileSync(path.join(candidate, 'node_modules', 'index.js'), 'utf8'),
    'export default 1',
  );
  const attestation = JSON.parse(
    readFileSync(path.join(candidate, 'node_modules', '.pockethost-node-packages.json'), 'utf8'),
  );
  assert.equal(attestation.owner, 'pockethost-node-packages');
  assert.equal(attestation.release, release);
  assert.equal(attestation.dependencyCount, 1);
  assert.ok(!existsSync(path.join(root, '.node-ports.lock')));
  assert.ok(
    !readdirSync(path.join(root, project.id)).some((name) => name.startsWith('.node-packages-')),
  );
  await assert.rejects(host.prepare(project.id, release, true), /Existing or ambiguous/);
  assert.equal(executed.length, 1);
});

test('build candidates prepare pinned dev dependencies without executing project scripts', async (t) => {
  const { root, projects, project } = fixture(t);
  const source = structuredClone(cleanSource);
  source.packageJson.scripts.build = 'vite build';
  source.packageJson.devDependencies = { vite: '7.0.0' };
  source.packageLock.packages[''].devDependencies = { vite: '7.0.0' };
  source.packageLock.packages['node_modules/vite'] = {
    version: '7.0.0',
    resolved: 'https://registry.npmjs.org/vite/-/vite-7.0.0.tgz',
    integrity: 'sha512-' + 'B'.repeat(86) + '==',
    dev: true,
  };
  const release = projects.stage(project.id, source).project.candidateRelease;
  const commands = [];
  const preparer = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (dir, args) => {
      commands.push([...args]);
      mkdirSync(path.join(dir, 'node_modules'), { mode: 0o700 });
      writeFileSync(path.join(dir, 'node_modules', 'index.js'), 'export default 1');
    },
  );
  const result = await preparer.prepare(project.id, release, true);
  assert.deepEqual(result, { release, dependencyCount: 2, prepared: true });
  assert.deepEqual(commands, [
    ['ci', '--ignore-scripts', '--no-bin-links', '--no-audit', '--no-fund', '--include=dev'],
  ]);
  assert.equal(preparer.verifyPrepared(project.id, release).verified, true);
  assert.equal(existsSync(path.join(root, project.id, 'releases', release, 'dist')), false);
});

test('temporary npm copy rejects changed bytes, extra entries and symbolic links', (t) => {
  const { root } = fixture(t);
  const original = path.join(root, 'original');
  const copied = path.join(root, 'copy');
  mkdirSync(original, { mode: 0o700 });
  mkdirSync(copied, { mode: 0o700 });
  writeFileSync(path.join(original, 'package.js'), 'const safe = true');
  writeFileSync(path.join(copied, 'package.js'), 'const safe = true');
  assert.doesNotThrow(() => verifyCopiedNodePackages(original, copied));
  writeFileSync(path.join(copied, 'package.js'), 'const safe = false');
  assert.throws(() => verifyCopiedNodePackages(original, copied), /differs/);
  writeFileSync(path.join(copied, 'package.js'), 'const safe = true');
  writeFileSync(path.join(copied, 'extra.js'), 'extra');
  assert.throws(() => verifyCopiedNodePackages(original, copied), /differs/);
  rmSync(path.join(copied, 'extra.js'));
  symlinkSync(path.join(original, 'package.js'), path.join(copied, 'linked.js'));
  assert.throws(() => verifyCopiedNodePackages(original, copied), /Unsafe npm dependency tree/);
});

test('dependency preparation refuses missing approval, active releases and stale candidates', async (t) => {
  const { root, projects, project, release } = fixture(t);
  let touched = 0;
  const host = new NodeDependencyPreparer(
    projects,
    root,
    () => true,
    async () => {
      touched++;
    },
  );
  await assert.rejects(host.prepare(project.id, release, false), /approval/);
  await assert.rejects(host.prepare(project.id, 'invalid', true), /release/);
  await assert.rejects(host.prepare(project.id, release, true), /Active or unverified/);
  const next = projects.stage(project.id, {
    ...cleanSource,
    packageJson: { ...cleanSource.packageJson, version: '1.0.1' },
    packageLock: {
      ...cleanSource.packageLock,
      version: '1.0.1',
      packages: {
        ...cleanSource.packageLock.packages,
        '': { ...cleanSource.packageLock.packages[''], version: '1.0.1' },
      },
    },
  }).project.candidateRelease;
  assert.notEqual(next, release);
  await assert.rejects(host.prepare(project.id, release, true), /candidate changed/);
  assert.equal(touched, 0);
  assert.ok(!existsSync(path.join(root, '.node-ports.lock')));
});

test('dependency installation errors clean private staging without installing into release', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const host = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      mkdirSync(path.join(dir, 'node_modules'), { mode: 0o700 });
      throw new Error('mock npm failure');
    },
  );
  await assert.rejects(host.prepare(project.id, release, true), /mock npm failure/);
  const candidate = projects.release(project.id, release).folder;
  assert.ok(!existsSync(path.join(candidate, 'node_modules')));
  assert.ok(!existsSync(path.join(candidate, 'node_modules', '.pockethost-node-packages.json')));
  assert.ok(!existsSync(path.join(root, '.node-ports.lock')));
  assert.ok(
    !readdirSync(path.join(root, project.id)).some((name) => name.startsWith('.node-packages-')),
  );
});

test('unreviewed package origin and lifecycle hooks never reach npm', async (t) => {
  const { root, projects, project } = fixture(t);
  const changed = {
    ...cleanSource,
    packageLock: {
      ...cleanSource.packageLock,
      packages: {
        ...cleanSource.packageLock.packages,
        'node_modules/is-odd': {
          ...cleanSource.packageLock.packages['node_modules/is-odd'],
          resolved: 'file:../foreign',
          hasInstallScript: true,
        },
      },
    },
  };
  const release = projects.stage(project.id, changed).project.candidateRelease;
  let executed = 0;
  const host = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async () => {
      executed++;
    },
  );
  await assert.rejects(host.prepare(project.id, release, true), /manual review/);
  assert.equal(executed, 0);
  assert.ok(!existsSync(path.join(root, '.node-ports.lock')));
});

test('failed source attestation prevents npm admission', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const sourceFile = path.join(root, project.id, 'releases', release, 'server.mjs');
  writeFileSync(sourceFile, 'console.log("tampered")');
  let executed = 0;
  const host = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async () => {
      executed++;
    },
  );
  await assert.rejects(host.prepare(project.id, release, true), /digest mismatch/);
  assert.equal(executed, 0);
});

test('installed packages re-attest exact bytes and reject later tampering', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const host = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (directory) => {
      mkdirSync(path.join(directory, 'node_modules'), { mode: 0o700 });
      writeFileSync(path.join(directory, 'node_modules', 'index.js'), 'export default 1');
    },
  );
  assert.throws(() => host.verifyPrepared(project.id, release), /ENOENT/);
  await host.prepare(project.id, release, true);
  assert.deepEqual(host.verifyPrepared(project.id, release), {
    release,
    dependencyCount: 1,
    verified: true,
  });
  writeFileSync(
    path.join(root, project.id, 'releases', release, 'node_modules', 'index.js'),
    'export default 2',
  );
  assert.throws(() => host.verifyPrepared(project.id, release), /digest mismatch/);
});

test('failed post-publish re-attestation rolls back only newly installed dependencies', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const preparer = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      mkdirSync(path.join(dir, 'node_modules'), { mode: 0o700 });
      writeFileSync(path.join(dir, 'node_modules', 'index.js'), 'export default 1');
    },
  );
  preparer.verifyPrepared = () => {
    throw new Error('mock published tree mismatch');
  };
  await assert.rejects(preparer.prepare(project.id, release, true), /published tree mismatch/);
  assert.equal(existsSync(path.join(root, project.id, 'releases', release, 'node_modules')), false);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
  assert.equal(projects.release(project.id, release).folder.includes(release), true);
});

test('npm symlinks and oversized package trees refuse publication without proof', async (t) => {
  const { root, projects, project, release } = fixture(t);
  for (const scenario of ['symlink', 'too-large']) {
    const host = new NodeDependencyPreparer(
      projects,
      root,
      () => false,
      async (directory) => {
        const modules = path.join(directory, 'node_modules');
        mkdirSync(modules, { mode: 0o700 });
        if (scenario === 'symlink') symlinkSync('/dev/null', path.join(modules, 'foreign'));
        else {
          writeFileSync(path.join(modules, 'huge.bin'), '');
          truncateSync(path.join(modules, 'huge.bin'), 96 * 1024 * 1024 + 1);
        }
      },
    );
    await assert.rejects(
      host.prepare(project.id, release, true),
      scenario === 'symlink' ? /Unsafe npm dependency tree/ : /exceed 96 MiB/,
    );
    const candidate = projects.release(project.id, release).folder;
    assert.equal(existsSync(path.join(candidate, 'node_modules')), false);
    assert.equal(
      existsSync(path.join(candidate, 'node_modules', '.pockethost-node-packages.json')),
      false,
    );
    assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
  }
});

test('candidate turning active during npm preparation refuses publish and cleans staging', async (t) => {
  const { root, projects, project, release } = fixture(t);
  let active = false;
  const host = new NodeDependencyPreparer(
    projects,
    root,
    () => active,
    async (directory) => {
      mkdirSync(path.join(directory, 'node_modules'), { mode: 0o700 });
      writeFileSync(path.join(directory, 'node_modules', 'index.js'), 'export default 1');
      active = true;
    },
  );
  await assert.rejects(
    host.prepare(project.id, release, true),
    /candidate changed during package preparation/,
  );
  assert.equal(existsSync(path.join(root, project.id, 'releases', release, 'node_modules')), false);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
});

test('npm output limit signals only its separate live group once and never an exited leader', async (t) => {
  const { root, projects } = fixture(t);
  const groups = [];
  const individual = [];
  const children = [];
  const spawn = t.mock.method(childProcess, 'spawn', (file, args, options) => {
    assert.equal(file, '/data/data/com.termux/files/usr/bin/npm');
    assert.deepEqual(args, ['ci', '--ignore-scripts']);
    assert.equal(options.detached, true);
    assert.equal(options.shell, false);
    const child = Object.assign(new EventEmitter(), {
      pid: 12345,
      exitCode: null,
      signalCode: null,
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: (signal) => individual.push(signal),
    });
    children.push(child);
    return child;
  });
  const kill = t.mock.method(process, 'kill', (...args) => {
    groups.push(args);
    return true;
  });
  syncBuiltinESMExports();
  try {
    const host = new NodeDependencyPreparer(projects, root, () => false);
    const run = host.execute(root, ['ci', '--ignore-scripts']);
    children[0].stdout.emit('data', Buffer.alloc(129 * 1024));
    children[0].stderr.emit('data', Buffer.alloc(1));
    children[0].emit('close', null);
    await assert.rejects(run, /Bounded npm dependency preparation failed/);
    assert.deepEqual(groups, [[-12345, 'SIGKILL']]);
    assert.deepEqual(individual, []);

    const exited = host.execute(root, ['ci', '--ignore-scripts']);
    children[1].exitCode = 0;
    children[1].stdout.emit('data', Buffer.alloc(129 * 1024));
    children[1].emit('close', 0);
    await assert.rejects(exited, /Bounded npm dependency preparation failed/);
    assert.deepEqual(groups, [[-12345, 'SIGKILL']]);
    assert.deepEqual(individual, []);
  } finally {
    spawn.mock.restore();
    kill.mock.restore();
    syncBuiltinESMExports();
  }
});

for (const operation of ['prepare', 'resolveLock']) {
  test(`npm ${operation} bounds missing close and preserves scratch and lock`, async (t) => {
    const { root, projects, project, release } = fixture(t);
    const child = Object.assign(new EventEmitter(), {
      pid: 12345,
      exitCode: 0,
      signalCode: null,
      stdout: Object.assign(new EventEmitter(), { destroy: t.mock.fn() }),
      stderr: Object.assign(new EventEmitter(), { destroy: t.mock.fn() }),
      kill: t.mock.fn(),
    });
    const spawn = t.mock.method(childProcess, 'spawn', () => child);
    const kill = t.mock.method(process, 'kill', () => true);
    syncBuiltinESMExports();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const host = new NodeDependencyPreparer(projects, root, () => false);
      const run =
        operation === 'prepare'
          ? host.prepare(project.id, release, true)
          : host.resolveLock(project.id, {
              expectedCandidate: release,
              expectedRevision: projects.inspect(project.id).deploymentCount,
              packageJson: cleanSource.packageJson,
            });
      const rejected = assert.rejects(run, /termination unverified/);
      if (operation === 'prepare') child.stdout.emit('data', Buffer.alloc(129 * 1024));
      else t.mock.timers.tick(120_000);
      t.mock.timers.tick(5_000);
      await rejected;
      assert.equal(kill.mock.callCount(), 0);
      assert.equal(child.kill.mock.callCount(), 0);
      assert.equal(child.stdout.destroy.mock.callCount(), 1);
      assert.equal(child.stderr.destroy.mock.callCount(), 1);
      const lock = path.join(root, '.node-ports.lock');
      const prefix = operation === 'prepare' ? '.node-packages-' : '.node-lock-';
      const scratch = readdirSync(path.join(root, project.id)).filter((name) =>
        name.startsWith(prefix),
      );
      assert.equal(scratch.length, 1);
      assert.equal(existsSync(lock), true);
      const candidate = projects.release(project.id, release).folder;
      assert.equal(existsSync(path.join(candidate, 'node_modules')), false);
      child.emit('close', 0);
      assert.equal(existsSync(lock), true);
      assert.equal(existsSync(path.join(root, project.id, scratch[0])), true);
    } finally {
      t.mock.timers.reset();
      spawn.mock.restore();
      kill.mock.restore();
      syncBuiltinESMExports();
    }
  });
}

test('ST-01 dependency workspace collision preserves pre-existing directory and releases lock', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const id = '11111111-1111-4111-8111-111111111111';
  const directory = path.join(root, project.id, '.node-packages-' + id);
  const marker = path.join(directory, 'existing.txt');
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(marker, 'preserve');
  const uuid = t.mock.method(crypto, 'randomUUID', () => id);
  syncBuiltinESMExports();
  try {
    let calls = 0;
    const host = new NodeDependencyPreparer(
      projects,
      root,
      () => false,
      async () => {
        calls++;
      },
    );
    await assert.rejects(host.prepare(project.id, release, true), { code: 'EEXIST' });
    assert.equal(calls, 0);
    assert.equal(readFileSync(marker, 'utf8'), 'preserve');
    assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
    const candidate = projects.release(project.id, release).folder;
    assert.equal(existsSync(path.join(candidate, 'node_modules')), false);
  } finally {
    uuid.mock.restore();
    syncBuiltinESMExports();
  }
});
