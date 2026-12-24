import assert from 'node:assert/strict';
import test from 'node:test';
import { requireRetirementUnpublished } from '../../src/modules/host/hosting-retirement-publication.ts';

const status = (id, state = 'stopped', url = null) => ({
  siteId: id,
  state,
  url,
  reason: null,
});

test('HLC retirement admits only exact unpublished project identities', async () => {
  for (const kind of ['site', 'node', 'python']) {
    const id = kind + '-' + 'a'.repeat(32);
    for (const state of ['stopped', 'failed']) {
      await requireRetirementUnpublished(
        id,
        () => false,
        (key) => status(key, state),
      );
    }
    for (const state of ['starting', 'url-assigned', 'stopping', 'unknown']) {
      await assert.rejects(
        requireRetirementUnpublished(
          id,
          () => false,
          (key) => status(key, state),
        ),
        /Unpublish/,
      );
    }
    await assert.rejects(
      requireRetirementUnpublished(
        id,
        () => false,
        () => status(kind + '-' + 'b'.repeat(32)),
      ),
      /Unpublish/,
    );
    await assert.rejects(
      requireRetirementUnpublished(
        id,
        () => false,
        (key) => status(key, 'failed', 'https://x.invalid'),
      ),
      /Unpublish/,
    );
  }
});

test('HLC retirement blocks named bindings and rechecks after Quick observation', async () => {
  const id = 'site-' + 'a'.repeat(32);
  let named = true;
  let reads = 0;
  const quick = (key) => {
    reads++;
    named = true;
    return status(key);
  };
  await assert.rejects(
    requireRetirementUnpublished(id, () => named, quick),
    /named domain/,
  );
  assert.equal(reads, 0);
  named = false;
  await assert.rejects(
    requireRetirementUnpublished(id, () => named, quick),
    /named domain/,
  );
  assert.equal(reads, 1);
});

test('HLC retirement preserves disabled adapter semantics and refuses invalid or unknown state', async () => {
  const id = 'python-' + 'a'.repeat(32);
  await requireRetirementUnpublished(id, () => false, null);
  await assert.rejects(
    requireRetirementUnpublished(id, () => true, null),
    /named domain/,
  );
  await assert.rejects(
    requireRetirementUnpublished('../foreign', () => false, null),
    /identity/,
  );
  await assert.rejects(
    requireRetirementUnpublished(
      id,
      () => false,
      () => {
        throw new Error('worker unavailable');
      },
    ),
    /worker unavailable/,
  );
});
