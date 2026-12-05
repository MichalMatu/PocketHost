import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import test from 'node:test';

// S11A design fixture. No HTTP listener, fetch, repository writes, real secrets,
// package commands, runtime control or automatic deployment.
const key = 'synthetic-s11a-test-key';
const sha = 'a'.repeat(40);
const previous = 'b'.repeat(40);
const binding = {
  enabled: true,
  owned: true,
  project: 'fixture-node',
  repository: 'example/safe-node',
  repositoryId: 123,
  ref: 'refs/heads/main',
  candidate: previous,
  revision: 3,
};
const push = {
  delivery: 'fixture-001',
  repository: binding.repository,
  repositoryId: binding.repositoryId,
  ref: binding.ref,
  after: sha,
  deleted: false,
  forced: false,
};
const sign = (raw) => 'sha256=' + createHmac('sha256', key).update(raw).digest('hex');

function fixtureGate() {
  const deliveries = new Set();
  const commits = new Set();
  let pending = null;
  return {
    admit(config, raw, signature, current) {
      if (config.enabled !== true || config.owned !== true) return 'disabled';
      if (typeof raw !== 'string' || Buffer.byteLength(raw) > 4096) return 'invalid';
      if (typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/.test(signature))
        return 'invalid';
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(raw)))) return 'invalid';
      let event;
      try {
        event = JSON.parse(raw);
      } catch {
        return 'invalid';
      }
      if (
        !event ||
        typeof event.delivery !== 'string' ||
        !/^[a-z0-9-]{1,80}$/.test(event.delivery) ||
        event.repository !== config.repository ||
        event.repositoryId !== config.repositoryId ||
        event.ref !== config.ref ||
        event.deleted !== false ||
        event.forced !== false ||
        typeof event.after !== 'string' ||
        !/^[a-f0-9]{40}$/.test(event.after) ||
        /^0{40}$/.test(event.after)
      )
        return 'invalid';
      if (
        current.project !== config.project ||
        current.owned !== true ||
        current.candidate !== config.candidate ||
        current.revision !== config.revision
      )
        return 'stale-candidate';
      if (deliveries.has(event.delivery) || commits.has(event.after)) return 'duplicate';
      if (pending !== null) return 'busy';
      if (deliveries.size >= 32) return 'capacity-limited';
      deliveries.add(event.delivery);
      commits.add(event.after);
      pending = {
        project: config.project,
        repository: config.repository,
        ref: config.ref,
        commit: event.after,
        candidate: current.candidate,
        revision: current.revision,
      };
      return { status: 'manual-review-required', intent: { ...pending } };
    },
    finishReview() {
      pending = null;
    },
  };
}

function submit(gate, changes = {}, config = binding, current = binding) {
  const raw = JSON.stringify({ ...push, ...changes });
  return gate.admit(config, raw, sign(raw), current);
}

test('S11A synthetic admission requires explicit opt-in and exact signed source identity', () => {
  const gate = fixtureGate();
  assert.equal(submit(gate, {}, { ...binding, enabled: false }), 'disabled');
  assert.equal(submit(gate, {}, { ...binding, owned: false }), 'disabled');
  const raw = JSON.stringify(push);
  assert.equal(gate.admit(binding, raw + ' ', sign(raw), binding), 'invalid');
  assert.equal(gate.admit(binding, raw, 'sha256=' + '0'.repeat(64), binding), 'invalid');
  for (const changes of [
    { repository: 'example/foreign' },
    { repositoryId: 456 },
    { ref: 'refs/heads/other' },
    { deleted: true },
    { forced: true },
    { after: '0'.repeat(40) },
    { after: 'main' },
  ]) {
    assert.equal(submit(gate, changes), 'invalid');
  }
  assert.deepEqual(submit(gate), {
    status: 'manual-review-required',
    intent: {
      project: binding.project,
      repository: binding.repository,
      ref: binding.ref,
      commit: sha,
      candidate: previous,
      revision: 3,
    },
  });
});

test('S11A fixture rejects replay, concurrent work and stale candidate revision', () => {
  const gate = fixtureGate();
  const other = { delivery: 'fixture-002', after: 'c'.repeat(40) };
  assert.equal(submit(gate, {}, binding, { ...binding, revision: 4 }), 'stale-candidate');
  assert.equal(submit(gate, {}, binding, { ...binding, owned: false }), 'stale-candidate');
  assert.equal(submit(gate).status, 'manual-review-required');
  assert.equal(submit(gate), 'duplicate');
  assert.equal(submit(gate, { delivery: 'fixture-003' }), 'duplicate');
  assert.equal(submit(gate, other), 'busy');
  gate.finishReview();
  assert.equal(submit(gate, other, binding, { ...binding, revision: 5 }), 'stale-candidate');
  assert.equal(submit(gate, other).status, 'manual-review-required');
  gate.finishReview();
  assert.equal(submit(gate, other), 'duplicate');
});

test('S11A fixture ledger fails closed when capacity is exhausted', () => {
  const gate = fixtureGate();
  for (let i = 1; i <= 32; i++) {
    const event = { delivery: 'fixture-' + i, after: i.toString(16).padStart(40, '0') };
    assert.equal(submit(gate, event).status, 'manual-review-required');
    gate.finishReview();
  }
  assert.equal(submit(gate), 'capacity-limited');
});
