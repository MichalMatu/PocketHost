import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  renameSync,
  readFileSync,
  existsSync,
  unlinkSync,
  symlinkSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { withStagedSourceArtifact } from '../../src/modules/host/hosting-source-artifact.ts';
import { restoreProvisionedNodeArchive } from '../../src/modules/host/node-archive-restore.ts';
import {
  readRunitRegistry,
  writeRunitRegistry,
} from '../../src/modules/host/termux-runit-registry.ts';
import {
  deleteReviewedArchive,
  inspectArchiveDeletion,
  inspectStoppedProjectDeletion,
  deleteStoppedProject,
} from '../../src/modules/host/hosting-archive-deletion.ts';
import {
  inspectProvisionedNodeArchive,
  inspectStoppedProvisionedNode,
} from '../../src/modules/host/node-archive-preflight.ts';
import { digest, runScript, nodeLogRun } from '../../src/modules/host/node-runit-probes.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';
import { retireNodeProject } from '../../src/modules/host/node-project-retirement.ts';

for (const deleting of [
  false,
  true,
  'direct',
  'changed',
  'alternate-js',
  'alternate-cjs',
  'failed',
])
  test(
    deleting === 'direct'
      ? 'direct stopped Node deletion uses exact retained scope'
      : deleting === 'changed'
        ? 'direct stopped Node deletion retains changed data after detach'
        : deleting === 'failed'
          ? 'failed-first-start retained Node candidate deletion requires exact inert ownership, not restore'
          : deleting === 'alternate-js' || deleting === 'alternate-cjs'
            ? 'retained Node ' + deleting + ' attests and restores exact reviewed entrypoint'
            : deleting === true
              ? 'provisioned Node deletion preserves independent backup and other port owner'
              : 'provisioned Node archive attests detached runtime, source and separate data; refuses tampering',
    async (t) => {
      const home = mkdtempSync(path.join(os.tmpdir(), 'node-archive-'));
      t.after(() => rmSync(home, { recursive: true, force: true }));
      const root = path.join(home, 'projects');
      const serviceRoot = path.join(home, 'services');
      const logRoot = path.join(home, 'logs');
      const nodeDataRoot = path.join(home, 'data');
      for (const dir of [serviceRoot, logRoot, nodeDataRoot]) mkdirSync(dir, { mode: 0o700 });
      const registerFile = path.join(home, 'registry.json');
      const projects = new NodeProjectHost(root);
      const project = projects.create('Archive fixture');
      const id = project.id;
      const alternate = deleting === 'alternate-js' || deleting === 'alternate-cjs';
      const entrypoint = alternate
        ? deleting === 'alternate-js'
          ? 'server.js'
          : 'server.cjs'
        : 'server.mjs';
      const manifest = {
        name: 'fixture',
        version: '1.0.0',
        scripts: { start: 'node ' + entrypoint },
      };
      const lock = {
        name: 'fixture',
        version: '1.0.0',
        lockfileVersion: 3,
        packages: { '': { name: 'fixture', version: '1.0.0' } },
      };
      let staged;
      if (alternate) {
        const staging = path.join(home, 'artifact-staging');
        mkdirSync(staging, { mode: 0o700 });
        const contents = new Map([
          ['package.json', Buffer.from(JSON.stringify(manifest))],
          ['package-lock.json', Buffer.from(JSON.stringify(lock))],
          [entrypoint, Buffer.from('console.log("fixture")')],
        ]);
        const entries = [...contents]
          .map(([relative, body]) => ({
            relative,
            bytes: body.length,
            sha256: digest(body),
          }))
          .sort((a, b) => a.relative.localeCompare(b.relative));
        staged = await withStagedSourceArtifact(
          staging,
          entries,
          {
            maxFiles: 10,
            maxFileBytes: 1024 * 1024,
            maxTotalBytes: 1024 * 1024,
            maxPathBytes: 160,
            maxDepth: 8,
          },
          (entry) => [contents.get(entry.relative)],
          (artifact) => projects.stageArtifact(id, artifact, null, project.deploymentCount).project,
        );
      } else {
        staged = projects.stage(id, {
          packageJson: manifest,
          packageLock: lock,
          serverSource: 'console.log("fixture")',
        }).project;
      }
      const release = staged.candidateRelease;
      const name = nodeHostingUnitName(id);
      const service = path.join(serviceRoot, name);
      const logs = path.join(logRoot, name);
      const folder = path.join(root, id);
      for (const dir of [
        service,
        logs,
        path.join(service, 'log'),
        path.join(service, 'supervise'),
        path.join(service, 'log/supervise'),
        path.join(nodeDataRoot, id),
        path.join(nodeDataRoot, id, 'db'),
      ])
        mkdirSync(dir, { mode: 0o700 });
      const put = (file, value, mode = 0o600) => writeFileSync(file, value, { mode });
      const state = {
        schema: 1,
        owner: 'pockethost-node-runit',
        projectId: id,
        unit: name,
        port: 19300,
        desired: 'stopped',
        activeRelease: release,
        lastGoodRelease: release,
        previousGoodRelease: null,
        process: null,
        readinessNonce: 'a'.repeat(48),
        history: [],
      };
      put(path.join(folder, '.pockethost-node-runtime.json'), JSON.stringify(state));
      const run = runScript(
        path.join(folder, 'releases', release),
        state.port,
        state.readinessNonce,
        {},
        entrypoint,
      );
      const log = nodeLogRun(logs);
      put(path.join(service, 'run'), run, 0o700);
      put(path.join(service, 'log/run'), log, 0o700);
      put(path.join(service, 'down'), '');
      put(
        path.join(service, '.pockethost-node-unit.json'),
        JSON.stringify({
          schema: 1,
          owner: state.owner,
          projectId: id,
          unit: name,
          port: state.port,
          readinessNonce: state.readinessNonce,
          runDigest: digest(run),
          logDigest: digest(log),
        }),
      );
      for (const name of ['supervise/ok', 'log/supervise/ok'])
        assert.equal(spawnSync('mkfifo', [path.join(service, name)]).status, 0);
      const file = path.join(nodeDataRoot, id, 'db/app.db');
      put(file, 'fixture data');
      put(path.join(logs, 'current'), 'fixture log');
      const preflight = {
        root,
        serviceRoot,
        logRoot,
        registerFile,
        nodeDataRoot,
        free: async () => true,
        status: async () => 'down: fixture',
      };
      // Package-manager links are opaque deletion entries, never followed.
      const dependency = path.join(folder, 'releases', release, 'node_modules');
      mkdirSync(dependency, { mode: 0o700 });
      mkdirSync(path.join(dependency, '.bin'), { mode: 0o700 });
      const external = path.join(home, 'protected-target');
      put(external, 'preserve target');
      symlinkSync(external, path.join(dependency, '.bin', 'fixture'));
      symlinkSync('../missing-package/bin', path.join(dependency, '.bin', 'dangling'));
      const registry = [
        { name, target: service, addedAt: '2026-12-15T00:00:00Z', runSha256: digest(run) },
      ];
      await assert.rejects(inspectStoppedProvisionedNode(preflight, id), /collision/);
      writeRunitRegistry(registerFile, registry);
      const ready = await inspectStoppedProvisionedNode(preflight, id);
      assert.equal(ready.state, 'attested-stopped');
      assert.equal(ready.activeRelease, release);
      assert.equal(ready.portReserved, false);
      await assert.rejects(
        inspectStoppedProvisionedNode({ ...preflight, status: async () => 'run: fixture' }, id),
        /stopped/,
      );
      await assert.rejects(
        inspectStoppedProvisionedNode({ ...preflight, free: async () => false }, id),
        /unoccupied/,
      );
      put(path.join(service, 'run'), 'changed');
      await assert.rejects(inspectStoppedProvisionedNode(preflight, id), /unit identity/);
      put(path.join(service, 'run'), run);
      assert.equal(existsSync(folder), true);
      assert.equal(existsSync(service), true);
      assert.equal(readFileSync(file, 'utf8'), 'fixture data');
      assert.deepEqual(readRunitRegistry(registerFile), registry);
      if (deleting === 'direct' || deleting === 'changed') {
        const backup = path.join(home, 'independent.snapshot');
        put(backup, 'backup');
        const context = { ...preflight, kind: 'node', pythonContainer: '' };
        const review = await inspectStoppedProjectDeletion(context, id);
        let retired = false;
        const retire = async () => {
          retired = true;
          return retireNodeProject({
            root,
            id,
            approval: {
              approved: true,
              expectedRevision: staged.deploymentCount,
              expectedCandidate: release,
              expectedActiveRelease: release,
            },
            inspect: () => projects.inspect(id),
            record: () => state,
            stopped: async () => true,
            detach: async (target) => {
              renameSync(service, target);
              writeRunitRegistry(registerFile, []);
              if (deleting === 'changed') put(file, 'changed during detach');
            },
            catalog: () => projects.list(),
          });
        };
        await assert.rejects(
          deleteStoppedProject(
            context,
            id,
            {
              approved: true,
              name: project.name,
              expectedRevision: 'stale',
            },
            retire,
          ),
          /current deletion revision/,
        );
        assert.equal(retired, false);
        const result = await deleteStoppedProject(
          context,
          id,
          {
            approved: true,
            name: project.name,
            expectedRevision: review.revision,
          },
          retire,
        );
        if (deleting === 'changed') {
          assert.deepEqual(result, { archived: id, state: 'archived-review-required' });
          assert.equal(readFileSync(file, 'utf8'), 'changed during detach');
          assert.equal(existsSync(path.join(root + '-retired', id)), true);
        } else {
          assert.deepEqual(result, { deleted: id, revision: review.revision });
          assert.equal(existsSync(path.join(nodeDataRoot, id)), false);
          assert.equal(existsSync(logs), false);
          assert.equal(existsSync(path.join(root + '-retired', id)), false);
        }
        assert.equal(existsSync(folder), false);
        assert.equal(readFileSync(backup, 'utf8'), 'backup');
        assert.equal(readFileSync(external, 'utf8'), 'preserve target');
        return;
      }
      // Existing retirement fixture detaches by rename, not a real service operation.
      writeRunitRegistry(registerFile, []);
      await retireNodeProject({
        root,
        id,
        approval: {
          approved: true,
          expectedRevision: staged.deploymentCount,
          expectedCandidate: release,
          expectedActiveRelease: release,
        },
        inspect: () => projects.inspect(id),
        record: () => state,
        stopped: async () => true,
        detach: async (target) => renameSync(service, target),
        catalog: () => projects.list(),
      });
      if (deleting === 'failed') {
        const retained = path.join(root + '-retired', id);
        const runtimeFile = path.join(retained, 'project/.pockethost-node-runtime.json');
        const failed = {
          ...state,
          activeRelease: null,
          lastGoodRelease: null,
          previousGoodRelease: null,
          history: [{ action: 'failed', release, at: '2026-12-15T00:00:00Z' }],
        };
        const options = { root, serviceRoot, logRoot, registerFile, nodeDataRoot };
        const context = { ...options, kind: 'node', pythonContainer: '' };
        put(runtimeFile, JSON.stringify(failed));
        assert.throws(() => inspectProvisionedNodeArchive(options, id), /not safely stopped/);
        put(
          runtimeFile,
          JSON.stringify({ ...failed, history: [{ ...failed.history[0], action: 'start' }] }),
        );
        assert.throws(() => inspectArchiveDeletion(context, id), /not safely stopped/);
        put(runtimeFile, JSON.stringify(failed));
        put(path.join(retained, 'unit/run'), 'tampered');
        assert.throws(() => inspectArchiveDeletion(context, id), /unit identity/);
        put(path.join(retained, 'unit/run'), run);
        const backup = path.join(home, 'independent.snapshot');
        put(backup, 'backup');
        const review = inspectArchiveDeletion(context, id);
        assert.equal(review.state, 'reviewed-retained');
        assert.equal(
          deleteReviewedArchive(context, id, {
            approved: true,
            name: project.name,
            expectedRevision: review.revision,
          }).deleted,
          id,
        );
        assert.equal(existsSync(retained), false);
        assert.equal(readFileSync(backup, 'utf8'), 'backup');
        assert.equal(readFileSync(external, 'utf8'), 'preserve target');
        return;
      }
      const options = { root, serviceRoot, logRoot, registerFile, nodeDataRoot };
      const review = () => inspectProvisionedNodeArchive(options, id);
      const deletion = inspectArchiveDeletion(
        { ...options, kind: 'node', pythonContainer: '' },
        id,
      );
      assert.deepEqual(
        deletion.scopes.map((item) => item.scope),
        ['archive', 'data', 'logs'],
      );
      assert.equal(deletion.state, 'reviewed-retained');
      const result = review();
      assert.equal(result.state, 'attested-retained');
      assert.equal(result.activeRelease, release);
      assert.equal(result.dataFiles, 1);
      assert.equal(result.portReserved, false);
      assert.equal(readFileSync(file, 'utf8'), 'fixture data');
      const retained = path.join(root + '-retired', id);
      const source = path.join(retained, 'project/releases', release, entrypoint);
      const original = readFileSync(source);
      put(source, 'tampered');
      assert.throws(review, alternate ? /Attested source file identity mismatch/ : /digest/);
      put(source, original);
      const other = projects.create('Other fixture');
      put(
        path.join(root, other.id, '.pockethost-node-runtime.json'),
        JSON.stringify({
          ...state,
          projectId: other.id,
          unit: nodeHostingUnitName(other.id),
          activeRelease: null,
          lastGoodRelease: null,
        }),
      );
      assert.equal(review().portReserved, true);
      put(path.join(retained, 'unit/run'), 'changed');
      assert.throws(review, /unit identity/);
      assert.equal(existsSync(folder), false);
      assert.equal(readFileSync(path.join(logs, 'current'), 'utf8'), 'fixture log');
      put(path.join(retained, 'unit/run'), run);
      if (deleting === true) {
        const backup = path.join(home, 'independent.snapshot');
        put(backup, 'backup');
        const context = { ...options, kind: 'node', pythonContainer: '' };
        const review = inspectArchiveDeletion(context, id);
        assert.deepEqual(
          deleteReviewedArchive(context, id, {
            approved: true,
            name: project.name,
            expectedRevision: review.revision,
          }),
          { deleted: id, revision: review.revision },
        );
        assert.equal(existsSync(retained), false);
        assert.equal(existsSync(path.join(nodeDataRoot, id)), false);
        assert.equal(existsSync(logs), false);
        assert.equal(readFileSync(backup, 'utf8'), 'backup');
        assert.equal(readFileSync(external, 'utf8'), 'preserve target');
        assert.equal(projects.inspect(other.id).id, other.id);
        assert.equal(existsSync(path.join(root, other.id, '.pockethost-node-runtime.json')), true);
        return;
      }
      const restore = { ...options, free: async () => true, status: async () => 'down: fixture' };
      const approve = { approved: true, expectedRevision: review().revision };
      await assert.rejects(restoreProvisionedNodeArchive(restore, id, approve), /port or catalog/);
      unlinkSync(path.join(root, other.id, '.pockethost-node-runtime.json'));
      await assert.rejects(
        restoreProvisionedNodeArchive(restore, id, { ...approve, expectedRevision: 'stale' }),
        /approval changed/,
      );
      const blocked = { ...restore, free: async () => false };
      await assert.rejects(restoreProvisionedNodeArchive(blocked, id, approve), /port or catalog/);
      assert.equal(existsSync(service), false);
      assert.equal(existsSync(folder), false);
      const restored = await restoreProvisionedNodeArchive(restore, id, approve);
      assert.equal(restored.state, 'stopped');
      assert.equal(projects.inspect(id).candidateRelease, release);
      assert.deepEqual(
        JSON.parse(readFileSync(path.join(folder, '.pockethost-node-runtime.json'), 'utf8')),
        state,
      );
      assert.equal(readFileSync(path.join(service, 'down'), 'utf8'), '');
      assert.equal(readFileSync(path.join(service, 'run'), 'utf8'), run);
      assert.equal(existsSync(path.join(service, 'supervise')), false);
      assert.equal(readRunitRegistry(registerFile)[0].name, name);
      assert.equal(readFileSync(file, 'utf8'), 'fixture data');
      assert.equal(readFileSync(path.join(logs, 'current'), 'utf8'), 'fixture log');
      assert.equal(existsSync(retained), false);
    },
  );
