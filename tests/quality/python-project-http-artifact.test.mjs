import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fixture, selection } from './python-project-http-fixture.mjs';

test('protected Python HTTP import consumes the pinned artifact and preserves the prior release on refusal', async (t) => {
  const { call, calls, projects, runtime, projectRoot, account } = await fixture(t);
  const { createHash } = await import('node:crypto');
  const { readdirSync } = await import('node:fs');
  const { withSourceArtifactScratch } =
    await import('../../src/modules/host/hosting-source-artifact.ts');
  const { withPinnedPythonArtifact } =
    await import('../../src/modules/host/python-github-source.ts');
  const create = await call('/', { name: 'Pinned disk HTTP fixture' });
  assert.equal(create.status, 201);
  const id = create.body.project.id;
  const route = '/' + id + '/stage';
  const input = {
    ...selection,
    expectedCandidate: null,
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [] },
    frontend: null,
    environment: { APP_SETTING: 'fixture-private-value' },
  };
  const old = await call(route, input);
  assert.equal(old.status, 200);
  const previous = old.body.project.candidateRelease;
  const releases = path.join(projectRoot, id, 'releases');
  const priorProof = readFileSync(path.join(releases, previous, '.pockethost-python-source.json'));
  const sources = [
    ['server.py', Buffer.from('print(2)')],
    ['assets/large.bin', Buffer.alloc(2 * 1024 * 1024, 65)],
    ['assets/empty.txt', Buffer.alloc(0)],
  ].map(([name, bytes]) => ({
    name,
    bytes,
    sha: createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex'),
  }));
  let corrupt = false,
    mismatch = false;
  const scratch = [];
  const rootSha = 'b'.repeat(40);
  runtime.start = async () => assert.fail('Unexpected runtime start');
  account.readPythonSource = async () => assert.fail('Unexpected legacy fallback');
  account.withPythonSourceArtifact = async (repository, commit, directory, consume) => {
    calls.push('artifact');
    const read = async (route, limit) => {
      assert.ok(Number.isInteger(limit) && limit > 0);
      if (route === '/commits/' + commit)
        return { sha: commit, commit: { tree: { sha: rootSha } } };
      if (route === '/git/trees/' + rootSha + '?recursive=1')
        return {
          sha: rootSha,
          truncated: false,
          tree: sources.map(({ name, bytes, sha }) => ({
            path: name,
            sha,
            size: bytes.length,
            type: 'blob',
            mode: '100644',
          })),
        };
      const row = sources.find((item) => route === '/git/blobs/' + item.sha);
      assert.ok(row);
      const bytes = Buffer.from(row.bytes);
      if (corrupt && bytes.length) bytes[0] ^= 1;
      return {
        sha: row.sha,
        size: row.bytes.length,
        encoding: 'base64',
        content: bytes.toString('base64'),
      };
    };
    return withSourceArtifactScratch('python', (root) => {
      scratch.push(root);
      return withPinnedPythonArtifact({ repository, commit, directory, read }, root, (source) =>
        consume(mismatch ? { ...source, commit: 'c'.repeat(40) } : source),
      );
    });
  };
  const update = { ...input, expectedCandidate: previous, commit: 'd'.repeat(40) };
  const retained = () => {
    assert.equal(projects.inspect(id).candidateRelease, previous);
    assert.deepEqual(readdirSync(releases), [previous]);
    assert.deepEqual(
      readFileSync(path.join(releases, previous, '.pockethost-python-source.json')),
      priorProof,
    );
  };
  const denied = await call(route, update, { 'x-pockethost-node-owner': 'wrong' });
  assert.equal(denied.status, 403);
  retained();
  assert.equal((await call(route, input)).status, 409);
  assert.deepEqual(calls, ['read']);
  corrupt = true;
  const refusal = await call(route, update);
  assert.ok(refusal.status >= 400);
  retained();
  corrupt = false;
  mismatch = true;
  assert.equal((await call(route, update)).status, 409);
  retained();
  mismatch = false;
  const staged = await call(route, update);
  assert.equal(staged.status, 200);
  const release = staged.body.project.candidateRelease;
  assert.notEqual(release, previous);
  assert.equal(projects.inspect(id).candidateRelease, release);
  assert.equal((await call('/')).body.projects[0].state, 'not-provisioned');
  const details = await call('/' + id + '/releases/' + release);
  assert.equal(details.status, 200);
  assert.equal(details.body.release.commit, update.commit);
  assert.equal(details.body.release.preparation, 'not-prepared');
  assert.equal(JSON.stringify(staged).includes('fixture-private-value'), false);
  const target = path.join(releases, release);
  const proof = JSON.parse(
    readFileSync(path.join(target, '.pockethost-python-source.json'), 'utf8'),
  );
  assert.equal(proof.schema, 1);
  for (const { name, bytes } of sources) {
    assert.deepEqual(readFileSync(path.join(target, 'source', name)), bytes);
    assert.equal(proof.files[name], createHash('sha256').update(bytes).digest('hex'));
  }
  assert.deepEqual(
    readFileSync(path.join(releases, previous, '.pockethost-python-source.json')),
    priorProof,
  );
  assert.equal(readdirSync(releases).length, 2);
  assert.ok(scratch.every((root) => !existsSync(root)));
  assert.deepEqual(calls, ['read', 'artifact', 'artifact', 'artifact']);
});
