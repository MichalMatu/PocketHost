import { checkNodeReleaseSyntax } from '../../src/modules/host/node-runit-tools.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCAL_NODE_ARTIFACT_MEDIA,
  stageNodeLocalArtifact,
} from '../../src/modules/host/node-github-artifact-http.ts';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  withStagedSourceArtifact,
  copyAttestedSourceFile,
  verifyAttestedSourceFile,
  withFramedSourceArtifact,
} from '../../src/modules/host/hosting-source-artifact.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';

const budget = {
  maxFiles: 100,
  maxFileBytes: 2 * 1024 * 1024,
  maxTotalBytes: 8 * 1024 * 1024,
  maxPathBytes: 160,
  maxDepth: 8,
};
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function scratch() {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'pockethost-artifact-')));
  const previous = path.join(root, 'previous-candidate');
  mkdirSync(previous, { mode: 0o700 });
  writeFileSync(path.join(previous, 'stay.txt'), 'prior bytes', { mode: 0o600 });
  const staging = path.join(root, 'staging');
  mkdirSync(staging, { mode: 0o700 });
  return {
    root,
    staging,
    previous,
    clean() {
      assert.deepEqual(readdirSync(staging), []);
      assert.equal(readFileSync(path.join(previous, 'stay.txt'), 'utf8'), 'prior bytes');
    },
  };
}

test('materializes 8 MiB sequentially, verifies exact paths and bytes and cleans private staging', async () => {
  const fixture = scratch();
  try {
    const blockSize = 64 * 1024;
    const fileBytes = 128 * 1024;
    const entries = Array.from({ length: 64 }, (_, number) => {
      const relative = 'assets/nested/f-' + number + '.bin';
      const block = Buffer.alloc(blockSize, number);
      const digest = createHash('sha256').update(block).update(block).digest('hex');
      return { relative, bytes: fileBytes, sha256: digest };
    });
    let active = 0,
      maxActive = 0;
    const began = performance.now(),
      before = process.resourceUsage().maxRSS;
    await withStagedSourceArtifact(
      fixture.staging,
      entries,
      budget,
      async function* (entry) {
        active++;
        maxActive = Math.max(maxActive, active);
        try {
          const value = Number(path.basename(entry.relative).slice(2, -4));
          for (let i = 0; i < 2; i++) yield Buffer.alloc(blockSize, value);
        } finally {
          active--;
        }
      },
      (artifact) => {
        assert.equal(artifact.bytes, budget.maxTotalBytes);
        assert.equal(artifact.files.length, entries.length);
        for (const entry of artifact.files) {
          assert.equal(entry.bytes, fileBytes);
          assert.equal(
            sha(readFileSync(path.join(artifact.directory, entry.relative))),
            entry.sha256,
          );
          assert.equal(
            entry.sha256,
            entries.find((item) => item.relative === entry.relative).sha256,
          );
        }
      },
    );
    assert.equal(maxActive, 1);
    fixture.clean();
    console.log(
      JSON.stringify({
        kind: 'source-artifact-fixture',
        bytes: budget.maxTotalBytes,
        files: entries.length,
        chunkBytes: blockSize,
        elapsedMs: Math.round(performance.now() - began),
        maxRssBeforeKiB: before,
        maxRssAfterKiB: process.resourceUsage().maxRSS,
        isolatedProcessPeak: false,
      }),
    );
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('rejects unsafe/duplicate/prefix and case-conflicting paths and over-budget before source reads', async () => {
  const fixture = scratch();
  let reads = 0;
  const read = () => {
    reads++;
    return [Buffer.from('x')];
  };
  const entry = (relative, bytes = 1) => ({ relative, bytes });
  const cases = [
    [entry('../escape')],
    [entry('/absolute')],
    [entry('src\\bad')],
    [entry('src/.env')],
    [entry('a'), entry('a')],
    [entry('src'), entry('src/file.js')],
    [entry('src/file.js'), entry('src')],
    [entry('src/A/x.js'), entry('src/a/y.js')],
    [entry('file', budget.maxFileBytes + 1)],
    Array.from({ length: 5 }, (_, i) => entry('big-' + i, budget.maxFileBytes)),
    Array.from({ length: budget.maxFiles + 1 }, (_, i) => entry('count-' + i)),
  ];
  try {
    for (const entries of cases) {
      await assert.rejects(
        withStagedSourceArtifact(fixture.staging, entries, budget, read, () =>
          assert.fail('published bad artifact'),
        ),
      );
      fixture.clean();
    }
    assert.equal(reads, 0);
    const link = path.join(fixture.root, 'unsafe');
    symlinkSync(fixture.staging, link);
    await assert.rejects(
      withStagedSourceArtifact(link, [entry('good')], budget, read, () =>
        assert.fail('symlink root'),
      ),
    );
    assert.equal(reads, 0);
    fixture.clean();
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('rejects wrong length, digest or interrupted source and cleans even after consumer failure', async () => {
  const fixture = scratch();
  const data = Buffer.from('safe source');
  const good = { relative: 'src/main.js', bytes: data.length, sha256: sha(data) };
  try {
    const cases = [
      { entry: good, read: () => [Buffer.from('x')] },
      { entry: good, read: () => [data, Buffer.from('x')] },
      { entry: { ...good, sha256: '0'.repeat(64) }, read: () => [data] },
      {
        entry: good,
        read: async function* () {
          yield data.subarray(0, 3);
          throw new Error('connection lost');
        },
      },
    ];
    for (const { entry, read } of cases) {
      await assert.rejects(
        withStagedSourceArtifact(fixture.staging, [entry], budget, read, () =>
          assert.fail('published bad artifact'),
        ),
      );
      fixture.clean();
    }
    await assert.rejects(
      withStagedSourceArtifact(
        fixture.staging,
        [good],
        budget,
        () => [data],
        () => {
          throw new Error('consumer refused');
        },
      ),
      /consumer refused/,
    );
    fixture.clean();
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('reports consumer and cleanup identity failures without deleting replacement staging', async () => {
  const fixture = scratch();
  const data = Buffer.from('safe source');
  const entry = { relative: 'main.js', bytes: data.length, sha256: sha(data) };
  let replacement;
  try {
    await assert.rejects(
      withStagedSourceArtifact(
        fixture.staging,
        [entry],
        budget,
        () => [data],
        (artifact) => {
          replacement = artifact.directory;
          renameSync(replacement, path.join(fixture.root, 'moved-artifact'));
          mkdirSync(replacement, { mode: 0o700 });
          writeFileSync(path.join(replacement, 'unrelated.txt'), 'do not delete', { mode: 0o600 });
          throw new Error('consumer refused');
        },
      ),
      (error) =>
        error instanceof AggregateError &&
        error.errors.length === 2 &&
        /consumer refused/.test(String(error.errors[0])) &&
        /identity changed/.test(String(error.errors[1])),
    );
    assert.equal(readFileSync(path.join(replacement, 'unrelated.txt'), 'utf8'), 'do not delete');
    assert.equal(readFileSync(path.join(fixture.previous, 'stay.txt'), 'utf8'), 'prior bytes');
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('computes a digest when a source adapter has no expected SHA256', async () => {
  const fixture = scratch();
  const data = Buffer.from('local source');
  try {
    await withStagedSourceArtifact(
      fixture.staging,
      [{ relative: 'main.js', bytes: data.length }],
      budget,
      (entry) => {
        assert.equal(Object.hasOwn(entry, 'sha256'), false);
        return [data];
      },
      (artifact) => {
        assert.deepEqual(artifact.files, [
          { relative: 'main.js', bytes: data.length, sha256: sha(data) },
        ]);
        assert.equal(
          readFileSync(path.join(artifact.directory, 'main.js'), 'utf8'),
          data.toString('utf8'),
        );
      },
    );
    fixture.clean();
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('legacy Node release proof supplies one exact descriptor for build and backup copies', () => {
  const fixture = scratch();
  try {
    const projects = new NodeProjectHost(path.join(fixture.root, 'projects'));
    const { id } = projects.create('Artifact descriptor');
    const pkg = {
      name: 'artifact-example',
      version: '1.0.0',
      private: true,
      scripts: { start: 'node server.mjs' },
    };
    const lock = {
      name: pkg.name,
      version: pkg.version,
      lockfileVersion: 3,
      packages: { '': { name: pkg.name, version: pkg.version } },
    };
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=';
    const input = {
      packageJson: pkg,
      packageLock: lock,
      serverSource: 'console.log("artifact")',
      extraFiles: { 'src/main.js': 'export const marker = true' },
      assetFiles: { 'public/logo.png': png },
    };
    const staged = projects.stage(id, input, null, 0);
    const release = staged.project.candidateRelease;
    const verified = projects.release(id, release);
    assert.deepEqual(
      verified.sourceFiles.map((file) => [file.relative, file.kind]),
      [
        ['package.json', 'root'],
        ['package-lock.json', 'root'],
        ['server.mjs', 'root'],
        ['src/main.js', 'extra'],
        ['public/logo.png', 'asset'],
      ],
    );
    assert.deepEqual(verified.sourceProofFiles, [
      '.pockethost-node-source.json',
      '.pockethost-node-extra-files.json',
      '.pockethost-node-asset-files.json',
    ]);
    const workspace = path.join(fixture.root, 'workspace');
    mkdirSync(workspace, { mode: 0o700 });
    for (const file of verified.sourceFiles) {
      copyAttestedSourceFile(verified.folder, workspace, file);
      verifyAttestedSourceFile(workspace, file);
      assert.equal(sha(readFileSync(path.join(workspace, file.relative))), file.sha256);
    }
    const extra = verified.sourceFiles.find((file) => file.kind === 'extra');
    assert(extra);
    writeFileSync(path.join(workspace, extra.relative), 'x'.repeat(extra.bytes));
    assert.throws(() => verifyAttestedSourceFile(workspace, extra), /bytes or identity changed/);
    assert.deepEqual(projects.candidateSource(id).extraFiles, input.extraFiles);
    assert.deepEqual(projects.candidateSource(id).assetFiles, input.assetFiles);
    assert.equal(projects.inspect(id).candidateRelease, release);
    fixture.clean();
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('larger mixed Node artifact commits exact compact proof, preserves prior release and rejects stale or tampered replay', async () => {
  const fixture = scratch();
  try {
    const projects = new NodeProjectHost(path.join(fixture.root, 'projects'));
    const { id } = projects.create('Artifact staged');
    const pkg = {
      name: 'artifact-large',
      version: '1.0.0',
      private: true,
      scripts: { start: 'node server.mjs' },
    };
    const lock = {
      name: pkg.name,
      version: pkg.version,
      lockfileVersion: 3,
      packages: { '': { name: pkg.name, version: pkg.version } },
    };
    const base = projects.stage(
      id,
      { packageJson: pkg, packageLock: lock, serverSource: 'console.log("old")' },
      null,
      0,
    ).project.candidateRelease;
    const records = new Map([
      ['package.json', Buffer.from(JSON.stringify(pkg))],
      ['package-lock.json', Buffer.from(JSON.stringify(lock))],
      ['server.mjs', Buffer.from('console.log("inert")')],
      [
        'public/logo.png',
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=',
          'base64',
        ),
      ],
      ...Array.from({ length: 60 }, (_, i) => [
        'src/nested/file-' + i + '.js',
        Buffer.from('/*' + 'a'.repeat(24 * 1024) + '*/'),
      ]),
    ]);
    const entries = Array.from(records, ([relative, data]) => ({
      relative,
      bytes: data.length,
      sha256: sha(data),
    }));
    assert(entries.reduce((n, entry) => n + entry.bytes, 0) > 1100 * 1024);
    let release;
    await withStagedSourceArtifact(
      fixture.staging,
      entries,
      budget,
      (entry) => [records.get(entry.relative)],
      (artifact) => {
        const result = projects.stageArtifact(id, artifact, base, 1);
        release = result.project.candidateRelease;
        const attested = projects.release(id, release);
        assert.equal(attested.sourceFiles.length, 64);
        assert.equal(attested.sourceProofFiles.length, 2);
        assert(attested.sourceProofFiles.includes('.pockethost-node-artifact.json'));
        assert.equal(attested.source.extraFiles, undefined);
        assert.equal(attested.source.assetFiles, undefined);
        assert.equal(JSON.parse(attested.sourceRevisionEvidence).schema, 4);
        assert.equal(projects.stageArtifact(id, artifact, release, 2).unchanged, true);
        assert.throws(() => projects.stageArtifact(id, artifact, base, 1), /candidate changed/);
        assert.throws(() => projects.candidateSource(id), /small-source editor/);
        writeFileSync(
          path.join(artifact.directory, 'src/nested/file-0.js'),
          'z'.repeat(records.get('src/nested/file-0.js').length),
        );
        assert.throws(
          () => projects.stageArtifact(id, artifact, release, 2),
          /bytes or identity changed/,
        );
        assert.equal(projects.inspect(id).candidateRelease, release);
        for (const file of attested.sourceFiles) {
          assert.equal(sha(readFileSync(path.join(attested.folder, file.relative))), file.sha256);
        }
      },
    );
    fixture.clean();
    const legacy = projects.release(id, base);
    assert.equal(legacy.sourceRevisionEvidence, JSON.stringify(legacy.source));
    assert.equal(projects.restoreCandidate(id).candidateRelease, base);
    assert.equal(projects.candidateSource(id).serverSource, 'console.log("old")');
    const stored = projects.release(id, release);
    writeFileSync(
      path.join(stored.folder, 'src/nested/file-0.js'),
      'x'.repeat(records.get('src/nested/file-0.js').length),
    );
    assert.throws(() => projects.release(id, release), /bytes or identity changed/);
    assert.equal(projects.inspect(id).candidateRelease, base);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('framed raw artifact splits every boundary, verifies bytes and final empty file before consume', async () => {
  const fixture = scratch();
  const data = Buffer.from('exact bytes');
  const entries = [
    { relative: 'src/main.js', bytes: data.length, sha256: sha(data) },
    { relative: 'public/empty.css', bytes: 0 },
  ];
  const manifest = Buffer.from(JSON.stringify(entries));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(manifest.length);
  const frame = Buffer.concat([size, manifest, data]);
  let consumed = 0;
  try {
    await withFramedSourceArtifact(
      fixture.staging,
      budget,
      (async function* () {
        for (const byte of frame) yield Uint8Array.of(byte);
      })(),
      frame.length,
      (artifact) => {
        consumed++;
        assert.equal(artifact.bytes, data.length);
        assert.deepEqual(readFileSync(path.join(artifact.directory, entries[0].relative)), data);
        assert.equal(readFileSync(path.join(artifact.directory, entries[1].relative)).length, 0);
        assert.equal(artifact.files[1].sha256, sha(Buffer.alloc(0)));
      },
    );
    assert.equal(consumed, 1);
    fixture.clean();
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('framed artifact refuses malformed manifest, truncation, trailing bytes, conflicts, and bad digest before consume', async () => {
  const fixture = scratch();
  const data = Buffer.from('abc');
  const good = { relative: 'src/main.js', bytes: data.length, sha256: sha(data) };
  function frame(entries, bytes = data) {
    const manifest = Buffer.from(JSON.stringify(entries));
    const header = Buffer.alloc(4);
    header.writeUInt32BE(manifest.length);
    return Buffer.concat([header, manifest, bytes]);
  }
  const valid = frame([good, { relative: 'empty.css', bytes: 0 }]);
  let consumed = 0;
  const invalid = [
    { bytes: valid.subarray(0, -1), declared: valid.length },
    { bytes: Buffer.concat([valid, Buffer.from('x')]), declared: valid.length },
    { bytes: valid, declared: valid.length + 1 },
    { bytes: frame([{ ...good, sha256: '0'.repeat(64) }]) },
    { bytes: frame([{ ...good, relative: '../bad' }]) },
    { bytes: frame([good, { ...good, relative: 'src/MAIN.js', bytes: 0 }]) },
    { bytes: frame([{ ...good, unexpected: true }]) },
    { bytes: frame([{ ...good, bytes: budget.maxFileBytes + 1 }]) },
    { bytes: Buffer.from([0, 0, 0, 2, 0xff, 0xfe]) },
    { bytes: Buffer.from([0, 1, 0, 1, 123]) },
  ];
  try {
    for (const item of invalid) {
      await assert.rejects(
        withFramedSourceArtifact(
          fixture.staging,
          budget,
          (async function* () {
            yield item.bytes;
          })(),
          item.declared ?? item.bytes.length,
          () => {
            consumed++;
          },
        ),
      );
      assert.equal(consumed, 0);
      fixture.clean();
    }
    await assert.rejects(
      withFramedSourceArtifact(
        fixture.staging,
        budget,
        (async function* () {
          yield valid.subarray(0, -1);
          throw new Error('disconnected');
        })(),
        valid.length,
        () => {
          consumed++;
        },
      ),
      /disconnected/,
    );
    assert.equal(consumed, 0);
    fixture.clean();
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('native local artifact stages larger exact source once and preserves prior candidate on invalid/stale input', async () => {
  const fixture = scratch();
  const projects = new NodeProjectHost(path.join(fixture.root, 'projects'));
  const { id } = projects.create('Local framed source');
  const pkg = {
    name: 'local-framed',
    version: '1.0.0',
    private: true,
    scripts: { start: 'node server.mjs' },
  };
  const lock = {
    name: pkg.name,
    version: pkg.version,
    lockfileVersion: 3,
    packages: { '': { name: pkg.name, version: pkg.version } },
  };
  const previous = projects.stage(
    id,
    { packageJson: pkg, packageLock: lock, serverSource: 'console.log("prior")' },
    null,
    0,
  ).project.candidateRelease;
  const records = new Map([
    ['package.json', Buffer.from(JSON.stringify(pkg))],
    ['package-lock.json', Buffer.from(JSON.stringify(lock))],
    ['server.mjs', Buffer.from('console.log("local inert")')],
    ...Array.from({ length: 60 }, (_, i) => [
      'src/local/file-' + i + '.js',
      Buffer.from('/*' + 'x'.repeat(24 * 1024) + '*/'),
    ]),
  ]);
  const manifest = Buffer.from(
    JSON.stringify(
      Array.from(records, ([relative, data]) => ({
        relative,
        bytes: data.length,
        sha256: sha(data),
      })),
    ),
  );
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(manifest.length);
  const frame = Buffer.concat([prefix, manifest, ...records.values()]);
  assert(frame.length > 1100 * 1024);
  function request(bytes, overrides = {}) {
    const timeouts = [];
    const result = {
      headers: {
        'content-type': LOCAL_NODE_ARTIFACT_MEDIA,
        'content-length': String(frame.length),
        'x-pockethost-source-candidate': previous,
        'x-pockethost-source-revision': '1',
        ...overrides,
      },
      setTimeout(value) {
        timeouts.push(value);
        return this;
      },
      destroy() {
        assert.fail('unexpected timeout');
      },
      async *[Symbol.asyncIterator]() {
        for (let i = 0; i < bytes.length; i += 65536) yield bytes.subarray(i, i + 65536);
      },
      timeouts,
    };
    return result;
  }
  let stageCalls = 0,
    scratchPath;
  const stage = (artifact, selection) => {
    stageCalls++;
    scratchPath = artifact.directory;
    return projects.stageArtifact(
      id,
      artifact,
      selection.expectedCandidate,
      selection.expectedRevision,
    );
  };
  try {
    for (const bad of [
      request(frame, { 'content-encoding': 'gzip' }),
      request(frame, { 'content-length': undefined }),
      request(frame, { 'transfer-encoding': 'chunked' }),
      request(frame, { 'x-pockethost-source-revision': '-1' }),
      request(frame, { 'x-pockethost-source-candidate': '/foreign' }),
      request(frame.subarray(0, -1)),
      request(Buffer.concat([frame, Buffer.from('x')])),
    ]) {
      await assert.rejects(stageNodeLocalArtifact(bad, stage));
      assert.equal(stageCalls, 0);
      assert.equal(projects.inspect(id).candidateRelease, previous);
    }
    const good = request(frame);
    const staged = await stageNodeLocalArtifact(good, stage);
    assert.equal(stageCalls, 1);
    assert.equal(good.timeouts[0], 20000);
    assert.equal(good.timeouts.at(-1), 0);
    assert.equal(existsSync(scratchPath), false);
    const release = staged.project.candidateRelease;
    assert.notEqual(release, previous);
    const proof = projects.release(id, release);
    for (const [relative, bytes] of records)
      assert.equal(sha(readFileSync(path.join(proof.folder, relative))), sha(bytes));
    assert.equal(projects.release(id, previous).source.server, 'console.log("prior")');
    await assert.rejects(stageNodeLocalArtifact(request(frame), stage), /candidate changed/);
    assert.equal(stageCalls, 2);
    assert.equal(existsSync(scratchPath), false);
    assert.equal(projects.inspect(id).candidateRelease, release);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('compact Node proof binds a reviewed alternate root entrypoint without changing legacy release evidence', async () => {
  const fixture = scratch();
  try {
    const projects = new NodeProjectHost(path.join(fixture.root, 'projects'));
    const { id } = projects.create('Direct root artifact');
    const basePkg = {
      name: 'direct-entry',
      version: '1.0.0',
      private: true,
      scripts: { start: 'node server.mjs' },
    };
    const lock = {
      name: basePkg.name,
      version: basePkg.version,
      lockfileVersion: 3,
      packages: { '': { name: basePkg.name, version: basePkg.version } },
    };
    const base = projects.stage(
      id,
      { packageJson: basePkg, packageLock: lock, serverSource: 'console.log("old")' },
      null,
      0,
    ).project.candidateRelease;
    const pkg = { ...basePkg, scripts: { start: 'node server.js' } };
    assert.throws(
      () =>
        projects.stage(
          id,
          { packageJson: pkg, packageLock: lock, serverSource: 'console.log("alternate")' },
          base,
          1,
        ),
      /node server.mjs/,
    );
    const stageWith = async (manifest, filename, consume) => {
      const records = new Map([
        ['package.json', Buffer.from(JSON.stringify(manifest))],
        ['package-lock.json', Buffer.from(JSON.stringify(lock))],
        [filename, Buffer.from('console.log("alternate")')],
      ]);
      const entries = Array.from(records, ([relative, data]) => ({
        relative,
        bytes: data.length,
        sha256: sha(data),
      }));
      return withStagedSourceArtifact(
        fixture.staging,
        entries,
        budget,
        (entry) => [records.get(entry.relative)],
        consume,
      );
    };
    let release;
    await stageWith(pkg, 'server.js', (artifact) => {
      const outcome = projects.stageArtifact(id, artifact, base, 1);
      release = outcome.project.candidateRelease;
      const attested = projects.release(id, release);
      assert.equal(attested.entrypoint, 'server.js');
      assert.equal(
        checkNodeReleaseSyntax(attested.folder, release, attested.entrypoint).status,
        'syntax-valid',
      );
      assert.equal(
        projects.candidates(id).find((candidate) => candidate.id === release)?.sourceIntegrity,
        'verified',
      );
      assert.equal(attested.source.server, 'console.log("alternate")');
      assert.equal(attested.sourceFiles.find((f) => f.relative === 'server.js').kind, 'root');
      assert.equal(
        attested.sourceFiles.some((f) => f.relative === 'server.mjs'),
        false,
      );
      assert.equal(JSON.parse(attested.sourceRevisionEvidence).schema, 4);
      assert.equal(projects.stageArtifact(id, artifact, release, 2).unchanged, true);
    });
    await stageWith(pkg, 'server.mjs', (artifact) => {
      assert.throws(
        () => projects.stageArtifact(id, artifact, release, 2),
        /artifact|root|entrypoint/i,
      );
    });
    await stageWith(
      { ...pkg, scripts: { start: 'node server.js --flag' } },
      'server.js',
      (artifact) => {
        assert.throws(
          () => projects.stageArtifact(id, artifact, release, 2),
          /direct root Node entrypoint/,
        );
      },
    );
    assert.equal(projects.inspect(id).candidateRelease, release);
    const legacy = projects.release(id, base);
    assert.equal(legacy.entrypoint, 'server.mjs');
    assert.equal(legacy.sourceRevisionEvidence, JSON.stringify(legacy.source));
    const attested = projects.release(id, release);
    const filename = path.join(attested.folder, 'server.js');
    const original = readFileSync(filename);
    writeFileSync(filename, Buffer.alloc(original.length, 120));
    assert.throws(() => projects.release(id, release), /bytes|identity|digest/i);
    assert.equal(projects.inspect(id).candidateRelease, release);
    writeFileSync(filename, original);
    assert.equal(projects.release(id, release).entrypoint, 'server.js');
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});
