import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  readPinnedStaticSource,
  withPinnedStaticArtifact,
  reviewPinnedStaticSource,
} from '../../src/modules/host/static-github-source.ts';

const sha = (c) => c.repeat(40);
const selection = { repository: 'fixture/site', commit: sha('a'), directory: 'docs' };
const root = sha('b');
const docs = sha('c');

function setup({
  modifyRows,
  modifyBlob,
  responseSha = selection.commit,
  additionalAssets = [],
} = {}) {
  const blob = (path, text) => {
    const bytes = Buffer.from(text);
    const sha = createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex');
    return { path, sha, type: 'blob', mode: '100644', size: bytes.length, bytes };
  };
  const assets = [
    blob('index.html', '<p>Fixture</p>'),
    blob('assets/style.css', 'p {color: teal}'),
    blob('README.md', 'Readme'),
    blob('feed.xml', '<feed/>'),
    blob('.env', 'Never imported'),
    ...additionalAssets.map(([name, bytes]) => blob(name, bytes)),
  ];
  const rows = assets.map(({ path, sha, type, mode, size }) => ({ path, sha, type, mode, size }));
  const responses = new Map([
    ['/commits/' + selection.commit, { sha: responseSha, commit: { tree: { sha: root } } }],
    [
      '/git/trees/' + root,
      {
        sha: root,
        truncated: false,
        tree: [{ path: 'docs', type: 'tree', mode: '040000', sha: docs }],
      },
    ],
    [
      '/git/trees/' + docs + '?recursive=1',
      { sha: docs, truncated: false, tree: modifyRows?.(rows) ?? rows },
    ],
  ]);
  const paths = [];
  const read = async (path, limit) => {
    paths.push(path);
    assert.ok(Number.isInteger(limit) && limit > 0);
    if (responses.has(path)) return responses.get(path);
    const asset = assets.find((item) => '/git/blobs/' + item.sha === path);
    assert.ok(asset);
    const value = {
      sha: asset.sha,
      size: asset.size,
      encoding: 'base64',
      content: asset.bytes.toString('base64'),
    };
    return modifyBlob?.(value) ?? value;
  };
  return { paths, read, assets };
}

test('review reports only eligible asset metadata; import reads and verifies the reviewed blobs', async () => {
  const { paths, read } = setup();
  const review = await reviewPinnedStaticSource(selection, read);
  assert.deepEqual(
    review.files.map(({ name }) => name),
    ['README.md', 'assets/style.css', 'feed.xml', 'index.html'],
  );
  assert.equal(review.excludedCount, 1);
  assert.equal(
    paths.some((path) => path.startsWith('/git/blobs/')),
    false,
  );
  assert.equal(JSON.stringify(review).includes('Never imported'), false);
  const files = await readPinnedStaticSource(selection, review.digest, read);
  assert.deepEqual(
    files.map(({ name }) => name),
    ['README.md', 'assets/style.css', 'feed.xml', 'index.html'],
  );
  assert.equal(files.find((file) => file.name === 'index.html').bytes.toString(), '<p>Fixture</p>');
  assert.equal(files.find((file) => file.name === 'feed.xml').bytes.toString(), '<feed/>');
  assert.equal(paths.filter((path) => path.startsWith('/git/blobs/')).length, 4);
});

test('refuses stale review before any blob and refuses mismatched source or bytes', async () => {
  const stale = setup();
  await assert.rejects(readPinnedStaticSource(selection, 'bad', stale.read), /review changed/);
  assert.equal(
    stale.paths.some((path) => path.startsWith('/git/blobs/')),
    false,
  );
  await assert.rejects(
    reviewPinnedStaticSource(selection, setup({ responseSha: sha('d') }).read),
    /source revision changed/,
  );
  const wrong = setup({
    modifyBlob: (value) => ({
      ...value,
      content: Buffer.alloc(value.size, 'q').toString('base64'),
    }),
  });
  const result = await reviewPinnedStaticSource(selection, wrong.read);
  await assert.rejects(readPinnedStaticSource(selection, result.digest, wrong.read), /blob bytes/);
});

test('refuses symlinks, oversized bundles and missing root index during review', async () => {
  for (const [modifyRows, expected] of [
    [(rows) => rows.map((row) => ({ ...row, mode: '120000' })), /links, submodules/],
    [(rows) => rows.map((row) => ({ ...row, size: 2 * 1024 * 1024 + 1 })), /per-file limit/],
    [(rows) => rows.filter((row) => row.path !== 'index.html'), /nonempty index/],
  ]) {
    const { paths, read } = setup({ modifyRows });
    await assert.rejects(reviewPinnedStaticSource(selection, read), expected);
    assert.equal(
      paths.some((path) => path.startsWith('/git/blobs/')),
      false,
    );
  }
});

test('Static artifact preserves the 100-file policy and exact Unicode asset names with one active acquisition', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'pockethost-static-artifact-'));
  const staging = path.join(root, 'staging');
  mkdirSync(staging, { mode: 0o700 });
  const extras = [
    ['assets/Zażółć (1).txt', Buffer.from('local content')],
    ['assets/empty.txt', Buffer.alloc(0)],
    ...Array.from({ length: 94 }, (_, i) => [
      'assets/file-' + i + '.txt',
      Buffer.alloc(80 * 1024, i),
    ]),
  ];
  try {
    const fixture = setup({ additionalAssets: extras });
    const review = await reviewPinnedStaticSource(selection, fixture.read);
    assert.equal(review.files.length, 100);
    assert(review.totalBytes > 7 * 1024 * 1024);
    const over = setup({
      additionalAssets: [...extras, ['assets/overflow.txt', Buffer.from('extra')]],
    });
    await assert.rejects(reviewPinnedStaticSource(selection, over.read), /hosting limits/);
    assert.equal(
      over.paths.some((route) => route.startsWith('/git/blobs/')),
      false,
    );
    let active = 0,
      peak = 0,
      consumed = 0;
    const read = async (route, limit) => {
      if (!route.startsWith('/git/blobs/')) return fixture.read(route, limit);
      active++;
      peak = Math.max(peak, active);
      try {
        await Promise.resolve();
        return await fixture.read(route, limit);
      } finally {
        active--;
      }
    };
    await withPinnedStaticArtifact(
      selection,
      review.digest,
      read,
      staging,
      ({ artifact, assets }) => {
        consumed++;
        assert.equal(artifact.bytes, review.totalBytes);
        assert.equal(artifact.files.length, 100);
        assert.deepEqual(
          assets.map(({ name }) => name),
          review.files.map(({ name }) => name),
        );
        for (const [index, item] of assets.entries()) {
          const entry = artifact.files[index];
          assert.equal(entry.relative, item.relative);
          const bytes = readFileSync(path.join(artifact.directory, entry.relative));
          const original = fixture.assets.find((asset) => asset.path === item.name);
          assert.deepEqual(bytes, original.bytes);
          assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256);
        }
      },
    );
    assert.equal(consumed, 1);
    assert.equal(peak, 1);
    assert.deepEqual(readdirSync(staging), []);
    const wrong = setup({
      additionalAssets: extras,
      modifyBlob: (value) => ({
        ...value,
        content: Buffer.alloc(value.size, 'z').toString('base64'),
      }),
    });
    await assert.rejects(
      withPinnedStaticArtifact(selection, review.digest, wrong.read, staging, () => {
        consumed++;
      }),
      /blob bytes/,
    );
    await assert.rejects(
      withPinnedStaticArtifact(selection, 'bad', fixture.read, staging, () => {
        consumed++;
      }),
      /review changed/,
    );
    assert.equal(consumed, 1);
    assert.deepEqual(readdirSync(staging), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
