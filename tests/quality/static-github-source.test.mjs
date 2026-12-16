import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readPinnedStaticSource,
  reviewPinnedStaticSource,
} from '../../src/modules/host/static-github-source.ts';

const sha = (c) => c.repeat(40);
const selection = { repository: 'fixture/site', commit: sha('a'), directory: 'docs' };
const root = sha('b');
const docs = sha('c');

function setup({ modifyRows, modifyBlob, responseSha = selection.commit } = {}) {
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
    blob('README.md', 'Excluded'),
    blob('.env', 'Never imported'),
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
  return { paths, read };
}

test('review reports only eligible asset metadata; import reads and verifies the reviewed blobs', async () => {
  const { paths, read } = setup();
  const review = await reviewPinnedStaticSource(selection, read);
  assert.deepEqual(
    review.files.map(({ name }) => name),
    ['assets/style.css', 'index.html'],
  );
  assert.equal(review.excludedCount, 2);
  assert.equal(
    paths.some((path) => path.startsWith('/git/blobs/')),
    false,
  );
  assert.equal(JSON.stringify(review).includes('Never imported'), false);
  const files = await readPinnedStaticSource(selection, review.digest, read);
  assert.deepEqual(
    files.map(({ name }) => name),
    ['assets/style.css', 'index.html'],
  );
  assert.equal(files[1].bytes.toString(), '<p>Fixture</p>');
  assert.equal(paths.filter((path) => path.startsWith('/git/blobs/')).length, 2);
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
