import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { nodeReleaseReviews } from '../../apps/admin/plugins/node-release-reviews.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-review-freshness-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projects = new NodeProjectHost(path.join(home, 'projects'));
  const { id } = projects.create('Review fixture');
  const source = {
    packageJson: {
      name: 'review-fixture',
      version: '1.0.0',
      scripts: { start: 'node server.mjs', build: 'node server.mjs --build' },
    },
    packageLock: {
      name: 'review-fixture',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: { '': { name: 'review-fixture', version: '1.0.0' } },
    },
    serverSource: "console.log('first')",
  };
  const release = projects.stage(id, source).project.candidateRelease;
  const replace = () =>
    projects.stage(id, { ...source, serverSource: "console.log('second')" }).project;
  const report = {
    release,
    status: 'review-required',
    dependencyCount: 0,
    installRequired: false,
    buildRequired: true,
    installCommand: null,
    buildCommand: ['npm', 'run', 'build'],
    blockers: [],
    executed: false,
  };
  const controls = {
    duringReview: () => {},
    duringRelease: () => {},
    duringArtifact: () => {},
  };
  const host = {
    inspect: (projectId) => projects.inspect(projectId),
    release: (projectId, releaseId) => {
      const current = projects.release(projectId, releaseId);
      controls.duringRelease();
      return current;
    },
  };
  const runtime = {
    reviewDependencySetup: () => {
      controls.duringReview();
      return report;
    },
  };
  const builder = {
    inspectBuilt: () => {
      controls.duringArtifact();
      throw new Error('No built artifact in fixture');
    },
    buildScript: () => source.packageJson.scripts.build,
  };
  const reviews = nodeReleaseReviews(host, runtime, null, builder, () => false);
  return { id, release, projects, replace, controls, reviews };
}

test('stable review is observational and does not create packages or build output', (t) => {
  const { id, release, projects, reviews } = fixture(t);
  const before = projects.inspect(id);
  const folder = projects.release(id, release).folder;
  const dependency = reviews.dependencyReview(id);
  assert.equal(dependency.release, release);
  assert.equal(dependency.executed, false);
  assert.deepEqual(dependency.rows, []);
  const build = reviews.buildReview(id);
  assert.equal(build.release, release);
  assert.equal(build.status, 'ready-to-build');
  assert.equal(build.artifactVerified, false);
  assert.equal(build.script, 'node server.mjs --build');
  assert.deepEqual(projects.inspect(id), before);
  assert.equal(existsSync(path.join(folder, 'node_modules')), false);
  assert.equal(existsSync(path.join(folder, 'dist')), false);
});

for (const name of ['dependencyReview', 'buildReview']) {
  test(name + ' rejects a replaced candidate during the initial review', (t) => {
    const { id, release, projects, controls, replace, reviews } = fixture(t);
    controls.duringReview = replace;
    assert.throws(() => reviews[name](id), /Candidate changed/);
    assert.notEqual(projects.inspect(id).candidateRelease, release);
  });

  test(name + ' rejects a change after the candidate source snapshot', (t) => {
    const { id, release, projects, controls, replace, reviews } = fixture(t);
    controls.duringRelease = replace;
    assert.throws(() => reviews[name](id), /Candidate changed/);
    assert.notEqual(projects.inspect(id).candidateRelease, release);
  });
}

test('build review rejects a restored release with a newer catalog revision', (t) => {
  const { id, release, projects, controls, replace, reviews } = fixture(t);
  const before = projects.inspect(id);
  controls.duringArtifact = () => {
    const next = replace();
    projects.restoreCandidate(id, next.candidateRelease, next.deploymentCount);
  };
  assert.throws(() => reviews.buildReview(id), /Candidate changed/);
  const after = projects.inspect(id);
  assert.equal(after.candidateRelease, release);
  assert.equal(after.deploymentCount, before.deploymentCount + 2);
});
