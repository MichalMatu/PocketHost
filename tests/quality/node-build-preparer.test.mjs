import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import {
  NodeBuildPreparer,
  stageNodeBuildBinaries,
} from '../../src/modules/host/node-build-preparer.ts';
import { NodeDependencyPreparer } from '../../src/modules/host/node-dependency-preparer.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-build-'));
  const root = path.join(home, 'projects');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projects = new NodeProjectHost(root);
  const project = projects.create('Owned builder');
  const source = {
    packageJson: {
      name: 'builder',
      version: '1.0.0',
      scripts: { start: 'node server.mjs', build: 'node server.mjs --build' },
    },
    packageLock: {
      name: 'builder',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: { '': { name: 'builder', version: '1.0.0' } },
    },
    serverSource: "console.log('build example')",
  };
  const release = projects.stage(project.id, source).project.candidateRelease;
  return { root, projects, project, release, source };
}
function artifact(dir) {
  mkdirSync(path.join(dir, 'dist'), { mode: 0o700 });
  writeFileSync(path.join(dir, 'dist', 'index.html'), '<h1>Built</h1>');
}

test('temporary npm CLI shims work without modifying published modules', (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-build-bins-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const modules = path.join(home, 'node_modules');
  const pkg = path.join(modules, 'vite');
  mkdirSync(path.join(pkg, 'bin'), { recursive: true, mode: 0o700 });
  writeFileSync(
    path.join(pkg, 'package.json'),
    JSON.stringify({
      name: 'vite',
      version: '7.0.0',
      bin: { vite: 'bin/vite.js' },
    }),
  );
  const entry = path.join(pkg, 'bin', 'vite.js');
  writeFileSync(entry, "console.log('dev-only cli')");
  assert.equal(stageNodeBuildBinaries(home), 1);
  const cmd = readFileSync(path.join(modules, '.bin', 'vite'), 'utf8');
  assert.match(cmd, /exec .*node.*vite\.js/);
  assert.equal(readFileSync(entry, 'utf8'), "console.log('dev-only cli')");
  assert.throws(() => stageNodeBuildBinaries(home), /pre-existing/);
});

test('reviewed command selection avoids unrelated duplicate npm binaries without changing default behavior', (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-build-bin-select-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const workspace = (name) => {
    const folder = path.join(home, name);
    mkdirSync(folder, { mode: 0o700 });
    for (const [pkg, command] of [
      ['playwright', 'playwright'],
      ['playwright-core', 'playwright'],
      ['typescript', 'tsc'],
      ['vite', 'vite'],
    ]) {
      const dir = path.join(folder, 'node_modules', pkg);
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: pkg, bin: { [command]: 'cli.js' } }),
      );
      writeFileSync(path.join(dir, 'cli.js'), 'console.log("fixture")');
    }
    return folder;
  };
  assert.throws(() => stageNodeBuildBinaries(workspace('default')), /EEXIST/);
  const selected = workspace('selected');
  assert.equal(stageNodeBuildBinaries(selected, { tsc: 'typescript', vite: 'vite' }), 2);
  assert.deepEqual(readdirSync(path.join(selected, 'node_modules', '.bin')).sort(), [
    'tsc',
    'vite',
  ]);
  assert.throws(
    () => stageNodeBuildBinaries(workspace('missing'), { tsc: 'vite' }),
    /Reviewed npm build command unavailable/,
  );
  assert.throws(
    () => stageNodeBuildBinaries(workspace('invalid'), { '../cmd': 'vite' }),
    /Invalid reviewed npm build command selection/,
  );
});

test('unsafe npm build entrypoints fail before constructing command shims', (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-build-bin-deny-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const pkg = path.join(home, 'node_modules', 'example');
  mkdirSync(pkg, { recursive: true, mode: 0o700 });
  writeFileSync(
    path.join(pkg, 'package.json'),
    JSON.stringify({
      name: 'example',
      bin: { cmd: '../../outside.js' },
    }),
  );
  assert.throws(() => stageNodeBuildBinaries(home), /Unsafe npm bin target/);
  assert.equal(existsSync(path.join(home, 'node_modules', '.bin')), false);
  writeFileSync(
    path.join(pkg, 'package.json'),
    JSON.stringify({
      name: 'example',
      bin: { cmd: 'bin/start.js' },
    }),
  );
  mkdirSync(path.join(pkg, 'bin'), { mode: 0o700 });
  symlinkSync(path.join(home, 'server.mjs'), path.join(pkg, 'bin', 'start.js'));
  assert.throws(() => stageNodeBuildBinaries(home), /Unsafe npm bin entrypoint/);
  assert.equal(existsSync(path.join(home, 'node_modules', '.bin')), false);
});

test('approved pinned npm install and build form an attestable deploy candidate without starting runit', async (t) => {
  const { root, projects, project, source } = fixture(t);
  const dependencySource = {
    ...source,
    packageJson: {
      ...source.packageJson,
      dependencies: { 'cli-helper': '1.0.0' },
    },
    packageLock: {
      ...source.packageLock,
      packages: {
        '': {
          ...source.packageLock.packages[''],
          dependencies: { 'cli-helper': '1.0.0' },
        },
        'node_modules/cli-helper': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/cli-helper/-/cli-helper-1.0.0.tgz',
          integrity: 'sha512-' + 'A'.repeat(86) + '==',
        },
      },
    },
  };
  const release = projects.stage(project.id, dependencySource).project.candidateRelease;
  const npm = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (workspace, args) => {
      assert.equal(args.at(-1), '--include=dev');
      const pkg = path.join(workspace, 'node_modules', 'cli-helper');
      mkdirSync(path.join(pkg, 'bin'), { mode: 0o700, recursive: true });
      writeFileSync(
        path.join(pkg, 'package.json'),
        JSON.stringify({
          name: 'cli-helper',
          version: '1.0.0',
          bin: { helper: 'bin/cli.js' },
        }),
      );
      writeFileSync(path.join(pkg, 'bin', 'cli.js'), "console.log('safe fixture')");
    },
  );
  await npm.prepare(project.id, release, true);
  assert.equal(npm.verifyPrepared(project.id, release).verified, true);
  const built = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (workspace) => {
      const shim = path.join(workspace, 'node_modules', '.bin', 'helper');
      assert.match(readFileSync(shim, 'utf8'), /cli\.js/);
      assert.equal(
        existsSync(path.join(projects.release(project.id, release).folder, 'node_modules', '.bin')),
        false,
      );
      artifact(workspace);
    },
  );
  await built.prepare(project.id, release, true);
  assert.equal(built.verifyBuilt(project.id, release).verified, true);
  const services = path.join(root, 'unit-services');
  const logs = path.join(root, 'unit-logs');
  mkdirSync(services, { mode: 0o700 });
  mkdirSync(logs, { mode: 0o700 });
  const runit = new NodeRunitHost(root, services, logs);
  runit.toolVersions = () => ({ nodeVersion: 'v26.13.0', npmVersion: '11.6.2' });
  assert.equal(runit.preview(project.id).allowed, true);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
  assert.deepEqual((await import('node:fs')).readdirSync(services), []);
  writeFileSync(
    path.join(projects.release(project.id, release).folder, 'dist', 'index.html'),
    'corrupted',
  );
  assert.equal(runit.preview(project.id).allowed, false);
});

test('multi-file build receives attested src, config and entry HTML in isolated workspace', async (t) => {
  const { root, projects, project, source } = fixture(t);
  const extraFiles = {
    'index.html': '<main>Hello from src</main>',
    'src/main.ts': 'console.log("build input")',
    'vite.config.ts': 'export default {}',
  };
  const release = projects.stage(project.id, { ...source, extraFiles }).project.candidateRelease;
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (workspace) => {
      for (const [name, value] of Object.entries(extraFiles)) {
        assert.equal(readFileSync(path.join(workspace, name), 'utf8'), value);
      }
      artifact(workspace);
    },
  );
  assert.equal((await host.prepare(project.id, release, true)).prepared, true);
  assert.deepEqual(host.inspectBuilt(project.id, release).files, ['index.html']);
  const original = projects.release(project.id, release).source.extraFiles;
  assert.deepEqual(original, extraFiles);
});

test('build refuses any changes to attested extra source before publishing dist', async (t) => {
  const { root, projects, project, source } = fixture(t);
  const release = projects.stage(project.id, {
    ...source,
    extraFiles: { 'src/main.ts': 'const original = true' },
  }).project.candidateRelease;
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (workspace) => {
      writeFileSync(path.join(workspace, 'src', 'main.ts'), 'const original = false');
      artifact(workspace);
    },
  );
  await assert.rejects(host.prepare(project.id, release, true), /modified verified extra source/);
  assert.equal(existsSync(path.join(projects.release(project.id, release).folder, 'dist')), false);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
});

test('binary frontend asset is copied into approved build and original remains attested', async (t) => {
  const { root, projects, project, source } = fixture(t);
  const release = projects.stage(project.id, {
    ...source,
    extraFiles: { 'index.html': '<img src="/logo.png">' },
    assetFiles: {
      'public/logo.png':
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=',
    },
  }).project.candidateRelease;
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (workspace) => {
      assert.equal(
        readFileSync(path.join(workspace, 'public', 'logo.png')).toString('base64'),
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=',
      );
      artifact(workspace);
    },
  );
  assert.equal((await host.prepare(project.id, release, true)).prepared, true);
  assert.equal(host.verifyBuilt(project.id, release).verified, true);
  assert.equal(
    projects.release(project.id, release).source.assetFiles['public/logo.png'],
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=',
  );
});

test('build cannot publish output after modifying source binary asset', async (t) => {
  const { root, projects, project, source } = fixture(t);
  const release = projects.stage(project.id, {
    ...source,
    assetFiles: {
      'public/logo.png':
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=',
    },
  }).project.candidateRelease;
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (workspace) => {
      writeFileSync(path.join(workspace, 'public', 'logo.png'), 'modified');
      artifact(workspace);
    },
  );
  await assert.rejects(host.prepare(project.id, release, true), /modified verified binary asset/);
  assert.equal(existsSync(path.join(projects.release(project.id, release).folder, 'dist')), false);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
});

test('explicit build approval publishes only proven dist and not a service', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const called = [];
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      called.push(dir);
      artifact(dir);
    },
  );
  assert.equal(host.buildScript(project.id, release), 'node server.mjs --build');
  await assert.rejects(host.prepare(project.id, release, false), /approval/);
  assert.equal(called.length, 0);
  const built = await host.prepare(project.id, release, true);
  assert.deepEqual(built, { release, entries: 1, bytes: 14, prepared: true });
  assert.equal(called.length, 1);
  assert.equal(host.verifyBuilt(project.id, release).verified, true);
  assert.deepEqual(host.inspectBuilt(project.id, release), {
    release,
    entries: 1,
    bytes: 14,
    files: ['index.html'],
    truncated: false,
  });
  const output = path.join(projects.release(project.id, release).folder, 'dist');
  assert.equal(readFileSync(path.join(output, 'index.html'), 'utf8'), '<h1>Built</h1>');
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
  await assert.rejects(host.prepare(project.id, release, true), /Existing or ambiguous/);
});

test('tampered build output cannot be readmitted', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (dir) => artifact(dir),
  );
  await host.prepare(project.id, release, true);
  writeFileSync(
    path.join(projects.release(project.id, release).folder, 'dist', 'index.html'),
    'tampered',
  );
  assert.throws(() => host.verifyBuilt(project.id, release), /integrity mismatch/);
  assert.throws(() => host.inspectBuilt(project.id, release), /integrity mismatch/);
});

test('failed or unsafe build leaves no dist or global lock', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      mkdirSync(path.join(dir, 'dist'), { mode: 0o700 });
      symlinkSync(path.join(dir, 'server.mjs'), path.join(dir, 'dist', 'external'));
    },
  );
  await assert.rejects(
    host.prepare(project.id, release, true),
    /Unsafe Node build artifact entry|no regular files/,
  );
  assert.equal(existsSync(path.join(projects.release(project.id, release).folder, 'dist')), false);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
});

test('post-publication proof failure removes only new dist, never source or services', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (dir) => artifact(dir),
  );
  host.verifyBuilt = () => {
    throw new Error('mock published artifact mismatch');
  };
  await assert.rejects(host.prepare(project.id, release, true), /published artifact mismatch/);
  assert.equal(existsSync(path.join(root, project.id, 'releases', release, 'dist')), false);
  assert.equal(existsSync(path.join(root, '.node-ports.lock')), false);
  assert.equal(projects.release(project.id, release).source.server, "console.log('build example')");
});

test('stale or active candidate never executes build', async (t) => {
  const { root, projects, project, release, source } = fixture(t);
  let executed = false;
  const host = new NodeBuildPreparer(
    projects,
    root,
    () => true,
    async () => {
      executed = true;
    },
  );
  await assert.rejects(host.prepare(project.id, release, true), /Active or unknown/);
  const next = projects.stage(project.id, {
    ...source,
    serverSource: source.serverSource + '\n// next version',
  }).project.candidateRelease;
  assert.notEqual(next, release);
  await assert.rejects(host.prepare(project.id, release, true), /candidate changed/);
  assert.equal(executed, false);
});

test('ST-01 build workspace collision preserves pre-existing directory and releases lock', async (t) => {
  const { root, projects, project, release } = fixture(t);
  const id = '11111111-1111-4111-8111-111111111111';
  const directory = path.join(root, project.id, '.node-build-' + id);
  const marker = path.join(directory, 'existing.txt');
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(marker, 'preserve');
  const uuid = t.mock.method(crypto, 'randomUUID', () => id);
  syncBuiltinESMExports();
  try {
    let calls = 0;
    const host = new NodeBuildPreparer(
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
    assert.equal(existsSync(path.join(candidate, 'dist')), false);
  } finally {
    uuid.mock.restore();
    syncBuiltinESMExports();
  }
});

for (const scenario of ['timeout', 'overflow', 'close', 'signal-error']) {
  test(`ST-02 build ${scenario} bounds termination and preserves unverified scratch`, async (t) => {
    const { root, projects, project, release } = fixture(t);
    const child = Object.assign(new EventEmitter(), {
      pid: 12345,
      exitCode: scenario === 'timeout' ? 0 : null,
      signalCode: null,
      stdout: Object.assign(new EventEmitter(), { destroy: t.mock.fn() }),
      stderr: Object.assign(new EventEmitter(), { destroy: t.mock.fn() }),
      kill: t.mock.fn(() => {
        if (scenario === 'signal-error') throw new Error('fixture signal failure');
        return true;
      }),
    });
    const spawn = t.mock.method(childProcess, 'spawn', (file, args, options) => {
      assert.equal(file, '/data/data/com.termux/files/usr/bin/npm');
      assert.deepEqual(args, ['run', 'build', '--ignore-scripts']);
      assert.equal(options.detached, true);
      assert.equal(options.shell, false);
      return child;
    });
    const kill = t.mock.method(process, 'kill', () => {
      if (scenario === 'signal-error') throw new Error('fixture group signal failure');
      return true;
    });
    syncBuiltinESMExports();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const host = new NodeBuildPreparer(projects, root, () => false);
      const run = host.prepare(project.id, release, true);
      const rejected = assert.rejects(
        run,
        scenario === 'close' ? /Bounded owned Node build failed/ : /termination unverified/,
      );
      if (scenario === 'timeout') t.mock.timers.tick(90_000);
      else {
        child.stdout.emit('data', Buffer.alloc(97 * 1024));
        child.stderr.emit('data', Buffer.alloc(1));
      }
      if (scenario === 'close') child.emit('close', 1);
      else t.mock.timers.tick(5_000);
      await rejected;
      assert.deepEqual(
        kill.mock.calls.map((call) => call.arguments),
        scenario === 'timeout' ? [] : [[-12345, 'SIGKILL']],
      );
      assert.equal(child.kill.mock.callCount(), scenario === 'signal-error' ? 1 : 0);
      assert.equal(child.stdout.destroy.mock.callCount(), scenario === 'close' ? 0 : 1);
      assert.equal(child.stderr.destroy.mock.callCount(), scenario === 'close' ? 0 : 1);
      const lock = path.join(root, '.node-ports.lock');
      const scratch = readdirSync(path.join(root, project.id)).filter((name) =>
        name.startsWith('.node-build-'),
      );
      assert.equal(scratch.length, scenario === 'close' ? 0 : 1);
      assert.equal(existsSync(lock), scenario !== 'close');
      assert.equal(
        existsSync(path.join(projects.release(project.id, release).folder, 'dist')),
        false,
      );
      if (scenario !== 'close') {
        child.emit('close', 0);
        assert.equal(existsSync(lock), true);
        assert.equal(existsSync(path.join(root, project.id, scratch[0])), true);
      }
    } finally {
      t.mock.timers.reset();
      spawn.mock.restore();
      kill.mock.restore();
      syncBuiltinESMExports();
    }
  });
}
