import assert from 'node:assert/strict';
import {
  closeSync,
  constants,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { PythonProjectRuntime } from '../../src/modules/host/python-project-runtime.ts';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';
import { readUnitStatusAsync } from '../../src/modules/host/node-runit-probes.ts';

export function pythonProjectRuntimeFixture(t, realSupervisor = false, statusOverride) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-project-runtime-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['projects', 'services', 'logs', 'registry'])
    mkdirSync(path.join(root, name), { mode: 0o700 });
  const projectRoot = path.join(root, 'projects');
  const serviceRoot = path.join(root, 'services');
  const registerFile = path.join(root, 'registry/services.json');
  const projects = new PythonProjectHost(projectRoot);
  const admin = new TermuxServiceAdmin(serviceRoot, registerFile);
  const running = new Set();
  const commands = [];
  const supervisors = new Map();
  const retirementCalls = [];
  let refuseRetirement = false;
  const attachSupervisor = (id) => {
    const fds = [];
    for (const folder of ['supervise', 'log/supervise']) {
      const dir = path.join(serviceRoot, id, folder);
      mkdirSync(dir, { mode: 0o700 });
      const fifo = path.join(dir, 'ok');
      const result = spawnSync('mkfifo', [fifo]);
      assert.equal(result.status, 0);
      fds.push(openSync(fifo, constants.O_RDWR | constants.O_NONBLOCK));
    }
    supervisors.set(id, fds);
  };
  t.after(() => {
    for (const fds of supervisors.values()) for (const fd of fds) closeSync(fd);
  });
  const proof = { launcher: 123, launcherTicks: '100', pid: 124, startTicks: '101' };
  admin.apply = async (command, id) => {
    commands.push([command, id]);
    const marker = path.join(serviceRoot, id, 'python-session.jsonl');
    if (command === 'once') {
      running.add(id);
      writeFileSync(marker, 'fixture', { mode: 0o600, flag: 'wx' });
    } else {
      running.delete(id);
      unlinkSync(marker);
    }
    return { changed: true, result: { exit: 0 } };
  };
  const host = new PythonProjectRuntime({
    projectRoot,
    snapshotRoot: path.join(root, 'snapshots'),
    serviceRoot,
    logRoot: path.join(root, 'logs'),
    registerFile,
    admin,
    container: 'pockethost-python-qa',
    free: async () => true,
    ...(realSupervisor
      ? {}
      : {
          retirementRun: async (_command, args) => {
            retirementCalls.push(args);
            if (refuseRetirement) return { exit: 1, output: '' };
            const id = path.basename(path.dirname(args.at(-1)));
            for (const fd of supervisors.get(id)) closeSync(fd);
            supervisors.delete(id);
            return { exit: 0, output: '' };
          },
        }),
    lifecycleEffects: {
      status: realSupervisor
        ? readUnitStatusAsync
        : (statusOverride ??
          (async (folder) =>
            running.has(path.basename(folder)) ? 'run: fixture' : 'down: fixture')),
      observe: (_status, marker) =>
        running.has(path.basename(path.dirname(marker))) ? proof : null,
      portFree: async () => true,
      groupAbsent: () => true,
      readiness: async () => true,
      metrics: (current) => ({
        pid: current.pid,
        startTicks: current.startTicks,
        memoryBytes: 32768,
        uptimeSeconds: 12,
      }),
    },
  });
  const stage = (
    project,
    previous,
    revision,
    data = {
      layout: 'environment',
      bindings: [{ environment: 'DB_URL', path: 'db/app.db', format: 'sqlite-url' }],
    },
    prepared = true,
  ) => {
    const result = projects.stage(project.id, previous, {
      repository: 'owner/repo',
      commit: revision.repeat(40),
      directory: '',
      files: { 'server.py': Buffer.from('print("' + revision + '")') },
      runtime: {
        source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
        profile: 'debian12-arm64',
        guestPackages: [],
        entrypointArgs: [],
        initializationArgs: null,
      },
      http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
      data,
      frontend: null,
      environment: {},
    });
    const release = result.candidateRelease;
    if (!prepared) return release;
    const folder = path.join(projectRoot, project.id, 'releases', release);
    mkdirSync(path.join(folder, 'venv'), { mode: 0o700 });
    mkdirSync(path.join(folder, 'venv/bin'), { mode: 0o700 });
    writeFileSync(path.join(folder, 'venv/bin/python'), '', { mode: 0o700 });
    writeFileSync(
      path.join(folder, '.python-venv-prepared.json'),
      JSON.stringify({ profile: 'debian12-arm64', requirementsSha256: null }),
      { mode: 0o600 },
    );
    return release;
  };
  return {
    host,
    projects,
    stage,
    commands,
    projectRoot,
    serviceRoot,
    root,
    registerFile,
    attachSupervisor,
    retirementCalls,
    refuseRetirement: () => (refuseRetirement = true),
  };
}
