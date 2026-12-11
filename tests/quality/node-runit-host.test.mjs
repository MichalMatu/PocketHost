import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeDependencyPreparer } from '../../src/modules/host/node-dependency-preparer.ts';
import { NodeBuildPreparer } from '../../src/modules/host/node-build-preparer.ts';
import {
  NodeRunitHost,
  probeOwnedNodeReadiness,
  selectUnreservedNodePort,
  runScript,
  readBoundedNodePreview,
} from '../../src/modules/host/node-runit-host.ts';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';
import { pollOwnedNode } from '../../src/modules/host/node-runit-probes.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';
import { stored } from '../../src/modules/host/node-runit-records.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-runit-'));
  const root = path.join(home, 'projects');
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  mkdirSync(serviceRoot, { mode: 0o700 });
  mkdirSync(logRoot, { mode: 0o700 });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projects = new NodeProjectHost(root);
  const project = projects.create('Runit example');
  return {
    home,
    root,
    serviceRoot,
    logRoot,
    projects,
    project,
    host: new NodeRunitHost(root, serviceRoot, logRoot),
  };
}
const source = {
  packageJson: { name: 'node-example', version: '1.0.0', scripts: { start: 'node server.mjs' } },
  packageLock: {
    name: 'node-example',
    version: '1.0.0',
    lockfileVersion: 3,
    packages: { '': { name: 'node-example', version: '1.0.0' } },
  },
  serverSource:
    "import http from 'node:http';\nhttp.createServer((_,r)=>r.end('ok')).listen(process.env.PORT,'127.0.0.1');",
};

test('M3 source validation and runtime inspection remain inert before explicit approval', async (t) => {
  const { projects, project, host, serviceRoot } = fixture(t);
  const initial = host.status(project.id);
  assert.equal(initial.state, 'not-provisioned');
  assert.equal(initial.healthDecision.action, 'none');
  assert.equal(initial.healthDecision.reason, 'not-provisioned');
  assert.equal(host.preview(project.id).reason, 'stage-source-first');
  const staged = projects.stage(project.id, source).project;
  assert.equal(projects.release(project.id, staged.candidateRelease).plan.dependencyCount, 0);
  const preview = host.preview(project.id);
  assert.equal(preview.release, staged.candidateRelease);
  assert.equal(preview.dependencyCount, 0);
  await assert.rejects(host.deploy(project.id, staged.candidateRelease, false), /approval/);
  await assert.rejects(host.stop(project.id, false), /stop required/);
  assert.equal(host.status(project.id).state, 'not-provisioned');
  assert.deepEqual(host.logs(project.id).lines, []);
  assert.equal((await import('node:fs')).readdirSync(serviceRoot).length, 0);
});

test('M3 dependency setup review is inert, pinned and excludes package lifecycle scripts', (t) => {
  const { host, project, projects, serviceRoot } = fixture(t);
  host.toolchain = () => ({
    status: 'review-required',
    missingTools: [],
    conflicts: [],
    nodeVersion: 'v26.0.0',
    npmVersion: '11.0.0',
  });
  const staged = projects.stage(project.id, source).project;
  const empty = host.reviewDependencySetup(project.id);
  assert.deepEqual(empty, {
    release: staged.candidateRelease,
    status: 'not-required',
    dependencyCount: 0,
    installRequired: false,
    buildRequired: false,
    installCommand: null,
    buildCommand: null,
    blockers: [],
    executed: false,
  });
  const nextSource = {
    ...source,
    packageJson: {
      ...source.packageJson,
      scripts: { start: 'node server.mjs', build: 'node build.mjs' },
      dependencies: { 'is-odd': '3.0.1' },
    },
    packageLock: {
      ...source.packageLock,
      packages: {
        '': {
          ...source.packageLock.packages[''],
          dependencies: { 'is-odd': '3.0.1' },
        },
        'node_modules/is-odd': {
          version: '3.0.1',
          resolved: 'https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz',
          integrity: 'sha512-' + 'A'.repeat(86) + '==',
        },
      },
    },
  };
  const updated = projects.stage(project.id, nextSource).project;
  const review = host.reviewDependencySetup(project.id);
  assert.equal(review.release, updated.candidateRelease);
  assert.equal(review.status, 'review-required');
  assert.equal(review.dependencyCount, 1);
  assert.deepEqual(review.installCommand, [
    'npm',
    'ci',
    '--ignore-scripts',
    '--no-bin-links',
    '--no-audit',
    '--no-fund',
    '--include=dev',
  ]);
  assert.deepEqual(review.buildCommand, ['npm', 'run', 'build']);
  assert.equal(review.executed, false);
  assert.deepEqual(review.blockers, []);
  assert.deepEqual(readdirSync(serviceRoot), []);
});

test('M3 dependency setup review blocks untrusted lock sources and unsupported toolchain', async (t) => {
  const { host, project, projects, root, serviceRoot } = fixture(t);
  const dependencySource = {
    ...source,
    packageJson: {
      ...source.packageJson,
      dependencies: { 'sample-pkg': '1.0.0' },
    },
    packageLock: {
      ...source.packageLock,
      packages: {
        '': {
          ...source.packageLock.packages[''],
          dependencies: { 'sample-pkg': '1.0.0' },
        },
        'node_modules/sample-pkg': {
          version: '1.0.0',
          resolved: 'file:../other-project',
          integrity: 'bad-integrity',
          hasInstallScript: true,
        },
      },
    },
  };
  const staged = projects.stage(project.id, dependencySource).project;
  host.toolchain = () => ({
    status: 'blocked',
    missingTools: ['npm'],
    conflicts: ['node-requires-26-or-newer'],
    nodeVersion: 'v22.0.0',
    npmVersion: null,
  });
  const result = host.reviewDependencySetup(project.id);
  assert.equal(result.status, 'blocked');
  assert.deepEqual(result.blockers, [
    'missing-tool:npm',
    'node-requires-26-or-newer',
    'unreviewed-source:node_modules/sample-pkg',
    'install-script:node_modules/sample-pkg',
  ]);
  assert.equal(result.executed, false);
  assert.deepEqual(readdirSync(serviceRoot), []);
  const file = path.join(root, project.id, 'releases', staged.candidateRelease, 'server.mjs');
  (await import('node:fs')).writeFileSync(file, 'console.log("tampered")');
  assert.throws(() => host.reviewDependencySetup(project.id), /digest mismatch/);
});

test('M3 reads installed Node tool versions without creating or starting a service', (t) => {
  const { host, serviceRoot } = fixture(t);
  const versions = host.toolVersions();
  assert.deepEqual(Object.keys(versions), ['nodeVersion', 'npmVersion']);
  for (const value of Object.values(versions)) {
    assert.ok(value === null || /^v?\d+\.\d+\.\d+$/.test(value));
  }
  assert.deepEqual(readdirSync(serviceRoot), []);
});

test('M3 cannot adopt preexisting service directory or symlink', (t) => {
  const { project, projects, host, serviceRoot, home } = fixture(t);
  projects.stage(project.id, source);
  const target = path.join(serviceRoot, nodeHostingUnitName(project.id));
  mkdirSync(target);
  assert.throws(() => host.preview(project.id), /collision/);
  rmSync(target, { recursive: true });
  symlinkSync(home, target);
  assert.throws(() => host.preview(project.id), /collision/);
});

test('M2 existing runit refuses protected and unregistered one-shot operations', async (t) => {
  const { home, serviceRoot } = fixture(t);
  const admin = new TermuxServiceAdmin(serviceRoot, path.join(home, 'registry.json'));
  await assert.rejects(admin.apply('once', 'sshd'), /Protected/);
  await assert.rejects(admin.apply('once', 'cloudflared'), /unavailable/);
  await assert.rejects(admin.apply('once', 'unknown-unit'), /unavailable/);
});

test('M3 readiness requires exact loopback nonce, not an arbitrary HTTP 200', async (t) => {
  const nonce = 'c'.repeat(48);
  const server = createServer((req, res) => {
    if (req.url === '/__pockethost/ready') {
      res.writeHead(200, { 'X-PocketHost-Ready': nonce });
      res.end('ready');
      return;
    }
    res.writeHead(200);
    res.end('foreign page');
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  assert.equal(await probeOwnedNodeReadiness(port, nonce), true);
  assert.equal(await probeOwnedNodeReadiness(port, 'd'.repeat(48)), false);
  assert.throws(() => probeOwnedNodeReadiness(0, nonce), /Unsafe/);
  assert.throws(() => probeOwnedNodeReadiness(port, 'invalid'), /Unsafe/);
});

test('M2 port planner rejects conflicts and never adopts already-reserved Node port', async () => {
  const touched = [];
  const port = await selectUnreservedNodePort(new Set([19300, 19302]), async (candidate) => {
    touched.push(candidate);
    return candidate !== 19301;
  });
  assert.equal(port, 19303);
  assert.deepEqual(touched, [19301, 19303]);
  await assert.rejects(
    selectUnreservedNodePort(new Set(Array.from({ length: 32 }, (_, i) => 19300 + i)), async () => {
      throw new Error('Reserved port was probed');
    }),
    /No unreserved/,
  );
});

test('M3 staging refuses tampered source before any runit command', async (t) => {
  const { projects, project, root, host } = fixture(t);
  const staged = projects.stage(project.id, source).project;
  const file = path.join(root, project.id, 'releases', staged.candidateRelease, 'server.mjs');
  (await import('node:fs')).writeFileSync(file, 'console.log("changed")');
  assert.throws(() => host.preview(project.id), /digest mismatch/);
  assert.equal(host.status(project.id).state, 'not-provisioned');
});

test('M3 resume refuses missing approval and never creates an unowned service', async (t) => {
  const { host, projects, project, serviceRoot } = fixture(t);
  const staged = projects.stage(project.id, source).project;
  await assert.rejects(host.start(project.id, false), /approval/);
  await assert.rejects(host.start(project.id, true), /No verified active Node release/);
  assert.deepEqual((await import('node:fs')).readdirSync(serviceRoot), []);
  assert.equal(host.status(project.id).state, 'not-provisioned');
  assert.equal(projects.inspect(project.id).candidateRelease, staged.candidateRelease);
});

test('M3 restart refuses approval or missing verified owner without any unit action', async (t) => {
  const { projects, project, host, serviceRoot } = fixture(t);
  projects.stage(project.id, source);
  await assert.rejects(host.restart(project.id, false), /approval/);
  await assert.rejects(host.restart(project.id, true), /No verified running Node release/);
  assert.deepEqual((await import('node:fs')).readdirSync(serviceRoot), []);
});

test('M3 restart retains both locks across stop and start and never starts if stop fails', async (t) => {
  const { project, host, root } = fixture(t);
  const { existsSync } = await import('node:fs');
  const locks = [
    path.join(root, '.node-ports.lock'),
    path.join(root, project.id, '.node-runtime.lock'),
  ];
  const calls = [];
  host.status = () => ({
    state: 'running',
    activeRelease: 'r-' + 'a'.repeat(32),
    lastGoodRelease: 'r-' + 'a'.repeat(32),
  });
  host.stopLocked = async (id) => {
    calls.push(['stop', id]);
    assert.ok(locks.every(existsSync));
    await assert.rejects(host.start(project.id, true), /EEXIST/);
  };
  host.startLocked = async (id) => {
    calls.push(['start', id]);
    assert.ok(locks.every(existsSync));
    await assert.rejects(host.stop(project.id, true), /EEXIST/);
    return { state: 'running', activeRelease: 'r-' + 'a'.repeat(32) };
  };
  const result = await host.restart(project.id, true);
  assert.equal(result.state, 'running');
  assert.deepEqual(calls, [
    ['stop', project.id],
    ['start', project.id],
  ]);
  assert.ok(locks.every((file) => !existsSync(file)));
  calls.length = 0;
  host.stopLocked = async () => {
    calls.push(['stop']);
    throw new Error('Owned process identity changed');
  };
  await assert.rejects(host.restart(project.id, true), /identity changed/);
  assert.deepEqual(calls, [['stop']]);
  assert.ok(locks.every((file) => !existsSync(file)));
  host.stopLocked = async () => undefined;
  host.startLocked = async () => {
    throw new Error('start failed');
  };
  await assert.rejects(host.restart(project.id, true), /start failed/);
  assert.ok(locks.every((file) => !existsSync(file)));
});

test('M3 refuses redundant deploy of current Node release before touching runit', async (t) => {
  const { host, project, projects, serviceRoot, root } = fixture(t);
  const release = projects.stage(project.id, source).project.candidateRelease;
  const operations = [];
  host.preview = () => ({ allowed: true, release });
  host.checkReleaseSyntax = () => ({ release, status: 'syntax-valid', executed: false });
  host.record = () => ({ activeRelease: release, desired: 'running' });
  host.halt = async () => {
    operations.push('halt');
  };
  host.initialize = async () => {
    operations.push('initialize');
  };
  await assert.rejects(
    host.deploy(project.id, release, true),
    /already active; use Start or Restart/,
  );
  assert.deepEqual(operations, []);
  assert.deepEqual(readdirSync(serviceRoot), []);
  assert.equal((await import('node:fs')).existsSync(path.join(root, '.node-ports.lock')), false);
});

test('M3 update refuses tampered last-good source before stopping its owned service', async (t) => {
  const { host, projects, project, root, serviceRoot } = fixture(t);
  const previous = projects.stage(project.id, source).project.candidateRelease;
  const candidate = projects.stage(project.id, {
    ...source,
    serverSource: source.serverSource + '\n// second release',
  }).project.candidateRelease;
  const operations = [];
  host.preview = () => ({ allowed: true, release: candidate });
  host.toolchain = () => ({ status: 'review-required', missingTools: [], conflicts: [] });
  host.record = () => ({
    activeRelease: previous,
    lastGoodRelease: previous,
    previousGoodRelease: null,
    desired: 'running',
    port: 19300,
  });
  host.halt = async () => {
    operations.push('halt');
  };
  host.initialize = async () => {
    operations.push('initialize');
  };
  writeFileSync(
    path.join(root, project.id, 'releases', previous, 'server.mjs'),
    'console.log("tampered")',
  );
  await assert.rejects(host.deploy(project.id, candidate, true), /source digest mismatch/);
  assert.deepEqual(operations, []);
  assert.deepEqual(readdirSync(serviceRoot), []);
  assert.equal((await import('node:fs')).existsSync(path.join(root, '.node-ports.lock')), false);
});

test('M3 rollback preflight verifies previous release without runit mutation', (t) => {
  const { host, project, projects, root, serviceRoot } = fixture(t);
  assert.deepEqual(host.rollbackPreview(project.id), {
    release: null,
    allowed: false,
    reason: 'no-previous-good-release',
  });
  const previous = projects.stage(project.id, source).project.candidateRelease;
  const next = projects.stage(project.id, {
    ...source,
    serverSource: source.serverSource + '\n// next',
  }).project.candidateRelease;
  host.record = () => ({
    activeRelease: next,
    previousGoodRelease: previous,
  });
  host.status = () => ({ state: 'running' });
  host.toolchain = () => ({
    status: 'review-required',
    missingTools: [],
    conflicts: [],
  });
  assert.deepEqual(host.rollbackPreview(project.id), {
    release: previous,
    allowed: true,
    reason: 'previous-release-verified',
  });
  host.status = () => ({ state: 'unknown' });
  assert.equal(host.rollbackPreview(project.id).reason, 'owned-process-identity-unknown');
  host.status = () => ({ state: 'stopped' });
  host.toolchain = () => ({
    status: 'blocked',
    missingTools: ['node'],
    conflicts: [],
  });
  assert.equal(host.rollbackPreview(project.id).reason, 'rollback-toolchain-blocked');
  host.toolchain = () => ({
    status: 'review-required',
    missingTools: [],
    conflicts: [],
  });
  writeFileSync(
    path.join(root, project.id, 'releases', previous, 'server.mjs'),
    'console.log("tampered")',
  );
  assert.equal(host.rollbackPreview(project.id).reason, 'rollback-release-not-verifiable');
  assert.deepEqual(readdirSync(serviceRoot), []);
});

test('M3 rollback cannot manage a project without prior verified healthy release', async (t) => {
  const { projects, project, host } = fixture(t);
  const staged = projects.stage(project.id, source).project;
  await assert.rejects(host.rollback(project.id, false), /approval/);
  await assert.rejects(host.rollback(project.id, true), /prior healthy/);
  await assert.rejects(host.deploy(project.id, staged.candidateRelease, true, true), /prior good/);
});

test('M3 syntax check is explicitly non-executing and rejects unavailable release', (t) => {
  const { projects, project, host } = fixture(t);
  assert.throws(() => host.checkBuild(project.id, 'r-' + '0'.repeat(32)), /admission/);
  const staged = projects.stage(project.id, source).project;
  const checked = host.checkBuild(project.id, staged.candidateRelease);
  assert.equal(checked.release, staged.candidateRelease);
  assert.equal(checked.executed, false);
  assert.equal(checked.status, 'syntax-valid');
});

test('M3 syntax check re-attests candidate and refuses tampered code', async (t) => {
  const { projects, project, root, host } = fixture(t);
  const staged = projects.stage(project.id, source).project;
  const file = path.join(root, project.id, 'releases', staged.candidateRelease, 'server.mjs');
  (await import('node:fs')).writeFileSync(file, 'console.log("changed")');
  assert.throws(() => host.checkBuild(project.id, staged.candidateRelease), /digest mismatch/);
  assert.equal(host.status(project.id).state, 'not-provisioned');
});

test('M3 runit launch drops inherited admin environment and validates fixed loopback port', () => {
  const folder =
    '/data/data/com.termux/files/home/PocketHost-NodeProjects/node-' +
    'c'.repeat(32) +
    '/releases/r-' +
    'd'.repeat(32);
  const script = runScript(folder, 19301, 'e'.repeat(48));
  assert.match(script, /env' -i/);
  assert.match(script, /PATH=/);
  assert.match(script, /NODE_ENV=/);
  assert.doesNotMatch(script, /export PORT/);
  assert.doesNotMatch(script, /NODE_OPTIONS=/);
  const configured = runScript(folder, 19301, 'e'.repeat(48), {
    APP_LABEL: "a'b; $(echo never)",
    POCKETHOST_DATA_DIR: '/private/data',
  });
  assert.ok(configured.includes("APP_LABEL='a'\\''b; $(echo never)'"));
  assert.ok(configured.includes("POCKETHOST_DATA_DIR='/private/data'"));
  assert.throws(
    () => runScript(folder, 19301, 'e'.repeat(48), { NODE_OPTIONS: '--import=x' }),
    /environment/,
  );
  assert.throws(() => runScript(folder, 8000, 'e'.repeat(48)), /launch/);
  assert.throws(() => runScript(folder, 19301, 'bad'), /launch/);
});

test('M3 owned log supervisor cannot be redirected through an arbitrary run command', (t) => {
  const { project, projects, host, serviceRoot } = fixture(t);
  projects.stage(project.id, source);
  // A foreign pre-existing unit, even with an apparent log directory, is
  // never adopted merely because it matches the deterministic Node name.
  const service = path.join(
    serviceRoot,
    'pockethost-' + project.id + '-s-' + project.id.slice(5, 17),
  );
  mkdirSync(service);
  assert.throws(() => host.preview(project.id), /collision/);
});

test('M3 invalid Node syntax is detected without start or service registration', async (t) => {
  const { projects, project, host, serviceRoot } = fixture(t);
  const invalid = { ...source, serverSource: 'function bad( {' };
  const staged = projects.stage(project.id, invalid).project;
  const result = host.checkBuild(project.id, staged.candidateRelease);
  assert.deepEqual(result, {
    release: staged.candidateRelease,
    status: 'syntax-invalid',
    executed: false,
  });
  assert.equal(host.status(project.id).state, 'not-provisioned');
  assert.deepEqual((await import('node:fs')).readdirSync(serviceRoot), []);
});

test('M3 direct loopback Node preview is bounded and never follows foreign response redirects', async (t) => {
  const server = createServer((req, res) => {
    if (req.url === '/too-large') return;
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<b>safe text preview</b>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  assert.equal(await readBoundedNodePreview(address.port), '<b>safe text preview</b>');
  assert.throws(() => readBoundedNodePreview(0), /port/);
});

test('M3 live health never probes or starts a project without verified runit ownership', async (t) => {
  const { projects, project, host, serviceRoot } = fixture(t);
  assert.deepEqual(await host.health(project.id), {
    state: 'not-provisioned',
    release: null,
    ready: null,
  });
  projects.stage(project.id, source);
  assert.deepEqual(await host.health(project.id), {
    state: 'not-provisioned',
    release: null,
    ready: null,
  });
  assert.deepEqual((await import('node:fs')).readdirSync(serviceRoot), []);
});

test('attested build artifacts allow deploy but tampered dist immediately blocks admission', async (t) => {
  const { host, projects, project, root } = fixture(t);
  const buildSource = {
    ...source,
    packageJson: {
      ...source.packageJson,
      scripts: { start: 'node server.mjs', build: 'node server.mjs --build' },
    },
  };
  const release = projects.stage(project.id, buildSource).project.candidateRelease;
  host.toolVersions = () => ({ nodeVersion: 'v26.13.0', npmVersion: '11.6.2' });
  assert.equal(host.preview(project.id).allowed, false);
  const preparer = new NodeBuildPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      mkdirSync(path.join(dir, 'dist'), { mode: 0o700 });
      writeFileSync(path.join(dir, 'dist', 'index.html'), 'ok');
    },
  );
  await preparer.prepare(project.id, release, true);
  assert.equal(host.preview(project.id).allowed, true);
  writeFileSync(path.join(root, project.id, 'releases', release, 'dist', 'index.html'), 'changed');
  assert.equal(host.preview(project.id).allowed, false);
});

test('build packages are attestable without granting build execution or deploy', async (t) => {
  const { host, projects, project, root } = fixture(t);
  const buildSource = {
    ...source,
    packageJson: {
      ...source.packageJson,
      scripts: { start: 'node server.mjs', build: 'vite build' },
      dependencies: { 'is-odd': '3.0.1' },
    },
    packageLock: {
      ...source.packageLock,
      packages: {
        '': { ...source.packageLock.packages[''], dependencies: { 'is-odd': '3.0.1' } },
        'node_modules/is-odd': {
          version: '3.0.1',
          resolved: 'https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz',
          integrity: 'sha512-' + 'A'.repeat(86) + '==',
        },
      },
    },
  };
  const release = projects.stage(project.id, buildSource).project.candidateRelease;
  host.toolVersions = () => ({ nodeVersion: 'v26.13.0', npmVersion: '11.6.2' });
  const review = host.reviewDependencySetup(project.id);
  assert.equal(review.buildRequired, true);
  assert.equal(review.status, 'review-required');
  assert.equal(review.installCommand.at(-1), '--include=dev');
  const preparer = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      mkdirSync(path.join(dir, 'node_modules'), { mode: 0o700 });
      writeFileSync(path.join(dir, 'node_modules', 'index.js'), 'export default 1');
    },
  );
  await preparer.prepare(project.id, release, true);
  assert.equal(host.reviewDependencySetup(project.id).status, 'prepared');
  assert.equal(host.preview(project.id).allowed, false);
  await assert.rejects(host.deploy(project.id, release, true), /not authorized/);
});

test('installed dependencies become deployable only after SHA-256 attestation', async (t) => {
  const { root, projects, project, host } = fixture(t);
  const dependentSource = {
    ...source,
    packageJson: {
      ...source.packageJson,
      dependencies: { 'is-odd': '3.0.1' },
    },
    packageLock: {
      ...source.packageLock,
      packages: {
        '': { name: 'node-example', version: '1.0.0', dependencies: { 'is-odd': '3.0.1' } },
        'node_modules/is-odd': {
          version: '3.0.1',
          resolved: 'https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz',
          integrity: 'sha512-' + 'A'.repeat(86) + '==',
        },
      },
    },
  };
  const release = projects.stage(project.id, dependentSource).project.candidateRelease;
  host.toolVersions = () => ({ nodeVersion: 'v26.13.0', npmVersion: '11.6.2' });
  assert.equal(host.preview(project.id).allowed, false);
  const preparer = new NodeDependencyPreparer(
    projects,
    root,
    () => false,
    async (dir) => {
      mkdirSync(path.join(dir, 'node_modules'), { mode: 0o700 });
      writeFileSync(path.join(dir, 'node_modules', 'index.js'), 'export default 1');
    },
  );
  assert.equal(host.reviewDependencySetup(project.id).status, 'review-required');
  await preparer.prepare(project.id, release, true);
  assert.equal(host.reviewDependencySetup(project.id).status, 'prepared');
  assert.equal(host.preview(project.id).allowed, true);
  writeFileSync(
    path.join(root, project.id, 'releases', release, 'node_modules', 'index.js'),
    'tampered',
  );
  assert.equal(host.preview(project.id).allowed, false);
  assert.equal(host.reviewDependencySetup(project.id).status, 'review-required');
});

test('public Node target refuses an unprovisioned owned project', async (t) => {
  const { host, project } = fixture(t);
  assert.equal(await host.publicationTarget(project.id), null);
  await assert.rejects(host.publicationTarget('foreign'));
});

test('read-only plan uses asynchronous version evidence and re-inspects the current candidate', async (t) => {
  const { host, project, projects, root, serviceRoot } = fixture(t);
  let probes = 0;
  let finish;
  host.readToolVersions = () => {
    probes++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  host.toolVersions = () => assert.fail('informational plan must not spawn synchronous probes');
  assert.equal((await host.previewForRead(project.id)).reason, 'stage-source-first');
  assert.equal(probes, 0);
  projects.stage(project.id, source);
  const pending = host.previewForRead(project.id);
  assert.equal(probes, 1);
  const updated = projects.stage(project.id, {
    ...source,
    serverSource: source.serverSource + '\n// second candidate',
  }).project;
  finish({ nodeVersion: 'v26.13.0', npmVersion: '11.6.2' });
  const result = await pending;
  assert.equal(result.release, updated.candidateRelease);
  assert.equal(result.allowed, true);
  assert.deepEqual(readdirSync(serviceRoot), []);
  const next = host.previewForRead(project.id);
  assert.equal(probes, 2);
  writeFileSync(
    path.join(root, project.id, 'releases', updated.candidateRelease, 'server.mjs'),
    'changed',
  );
  finish({ nodeVersion: 'v26.13.0', npmVersion: '11.6.2' });
  await assert.rejects(next, /digest mismatch/);
});

test('overlapping version reads share an in-flight probe but completed observations are not cached', async (t) => {
  const { host, serviceRoot } = fixture(t);
  const first = host.readToolVersions();
  assert.equal(host.readToolVersions(), first);
  const result = await first;
  assert.deepEqual(Object.keys(result), ['nodeVersion', 'npmVersion']);
  for (const value of Object.values(result)) {
    assert.ok(value === null || /^v?\d+\.\d+\.\d+$/.test(value));
  }
  const next = host.readToolVersions();
  assert.notEqual(next, first);
  await next;
  assert.deepEqual(readdirSync(serviceRoot), []);
});

test('Node launch environment rejects every ASCII control character', () => {
  for (const code of [...Array.from({ length: 32 }, (_, i) => i), 127]) {
    assert.throws(
      () =>
        runScript('/safe/release', 19300, 'a'.repeat(48), { APP_VALUE: String.fromCharCode(code) }),
      /Invalid application launch environment/,
    );
  }
  assert.ok(runScript('/safe/release', 19300, 'a'.repeat(48), { APP_VALUE: 'safe value' }));
});

test('Node lifecycle polling shares one deadline and rejects late success', async () => {
  let time = 0;
  const deadlines = [];
  const waits = [];
  const wait = async (ms) => {
    waits.push(ms);
    time += ms;
  };
  const result = await pollOwnedNode(
    async (deadline) => {
      deadlines.push(deadline);
      time += 1500;
      return deadlines.length === 2 ? true : null;
    },
    120,
    3000,
    () => time,
    wait,
  );
  assert.equal(result, null);
  assert.deepEqual(deadlines, [3000, 3000]);
  assert.deepEqual(waits, [250]);
  time = 0;
  const ready = await pollOwnedNode(
    async () => {
      time += 500;
      return { pid: 41, ticks: '420' };
    },
    40,
    1000,
    () => time,
    wait,
  );
  assert.deepEqual(ready, { pid: 41, ticks: '420' });
});

test('deploy shares existing lifecycle locks and preserves a competing project lock', async (t) => {
  const { host, project, projects, root } = fixture(t);
  const release = projects.stage(project.id, source).project.candidateRelease;
  const { existsSync } = await import('node:fs');
  const globalLock = path.join(root, '.node-ports.lock');
  const projectLock = path.join(root, project.id, '.node-runtime.lock');
  host.preview = () => ({ allowed: true, release });
  host.record = () => {
    assert.ok(existsSync(globalLock));
    assert.ok(existsSync(projectLock));
    return { activeRelease: release, desired: 'running' };
  };
  writeFileSync(projectLock, 'competing owner', { mode: 0o600 });
  await assert.rejects(host.deploy(project.id, release, true), /EEXIST/);
  assert.equal(existsSync(globalLock), false);
  assert.equal((await import('node:fs')).readFileSync(projectLock, 'utf8'), 'competing owner');
  rmSync(projectLock);
  await assert.rejects(host.deploy(project.id, release, true), /already active/);
  assert.equal(existsSync(globalLock), false);
  assert.equal(existsSync(projectLock), false);
});

test('Node recovery record preserves legacy defaults and rejects inconsistent persisted intent', (t) => {
  const { project } = fixture(t);
  const state = {
    schema: 1,
    owner: 'pockethost-node-runit',
    projectId: project.id,
    unit: nodeHostingUnitName(project.id),
    port: 19300,
    desired: 'stopped',
    activeRelease: null,
    lastGoodRelease: null,
    process: null,
    readinessNonce: 'a'.repeat(48),
    history: [],
  };
  assert.deepEqual(stored(JSON.stringify(state), project.id), state);
  const recovery = {
    schema: 1,
    desired: 'stopped',
    restoreOnBoot: true,
    restartOnCrash: true,
    revision: 1,
    attempts: 0,
    lastAttemptAtMs: null,
    pending: false,
  };
  assert.deepEqual(stored(JSON.stringify({ ...state, recovery }), project.id).recovery, recovery);
  assert.throws(
    () =>
      stored(
        JSON.stringify({ ...state, recovery: { ...recovery, desired: 'running' } }),
        project.id,
      ),
    /Unsafe Node recovery intent/,
  );
  assert.throws(
    () => stored(JSON.stringify({ ...state, recovery: { ...recovery, revision: 0 } }), project.id),
    /Invalid recovery record/,
  );
});

test('Node manual stop persists intent before halt and settles only after verified stop', async (t) => {
  const { project, host } = fixture(t);
  const state = {
    desired: 'running',
    activeRelease: 'r-' + 'a'.repeat(32),
    process: { pid: 123, ticks: '456' },
    history: [],
    recovery: {
      schema: 1,
      desired: 'running',
      restoreOnBoot: true,
      restartOnCrash: true,
      revision: 3,
      attempts: 1,
      lastAttemptAtMs: 100,
      pending: true,
    },
  };
  let saved = structuredClone(state);
  host.record = () => structuredClone(saved);
  host.writeState = (_, value) => {
    saved = structuredClone(value);
  };
  host.status = () => ({ state: saved.desired });
  host.halt = async () => {
    assert.equal(saved.recovery.desired, 'stopped');
    assert.equal(saved.recovery.pending, true);
    assert.deepEqual(saved.process, state.process);
    throw new Error('stop unverified');
  };
  await assert.rejects(host.stop(project.id, true), /stop unverified/);
  assert.equal(saved.desired, 'running');
  assert.equal(saved.recovery.revision, 4);
  host.halt = async () => {
    assert.equal(saved.recovery.desired, 'stopped');
    assert.equal(saved.recovery.pending, true);
  };
  await host.stop(project.id, true);
  assert.equal(saved.desired, 'stopped');
  assert.equal(saved.process, null);
  assert.equal(saved.recovery.revision, 6);
  assert.equal(saved.recovery.pending, false);
  assert.equal(saved.recovery.restartOnCrash, true);
});
