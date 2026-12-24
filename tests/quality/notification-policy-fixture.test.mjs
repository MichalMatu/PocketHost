import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRuntimeEvent, runtimeEventHistory } from '../../src/shared/runtime-diagnostics.ts';

// S10B design fixture only. No runtime imports this model. No credentials,
// destination, real transport, timers, storage or automatic retries.
const minute = 60_000;
const maxAge = 5 * minute;
const maxAttempts = 3;
const channels = ['telegram', 'discord'];
const codes = ['manual-start-health-failed', 'manual-stop-uncertain'];

function fixturePolicy(simulatedReceipt) {
  const ledger = new Map(channels.map((channel) => [channel, new Map()]));
  let lastNow = 0;
  return (channel, line, now, ownedFixture, enabled = false) => {
    if (!ledger.has(channel) || enabled !== true || ownedFixture !== true) return 'disabled';
    if (!Number.isSafeInteger(now) || now < lastNow) return 'invalid-clock';
    lastNow = now;
    const event = runtimeEventHistory([line])[0];
    if (!event || !codes.includes(event.code)) return 'ignored';
    const at = Date.parse(event.timestamp);
    if (at > now || now - at >= maxAge) return 'stale';
    const entries = ledger.get(channel);
    for (const [key, attemptedAt] of entries) {
      if (now - attemptedAt >= maxAge) entries.delete(key);
    }
    const key = JSON.stringify([event.instanceId, event.code, at]);
    if (entries.has(key)) return 'duplicate';
    if ([...entries.values()].filter((time) => now - time < minute).length >= maxAttempts)
      return 'rate-limited';
    if (entries.size >= 20) return 'capacity-limited';
    // Reserve before simulated delivery. An ambiguous result consumes its attempt.
    entries.set(key, now);
    try {
      const result = simulatedReceipt(channel, {
        code: event.code,
        instanceId: event.instanceId,
        timestamp: new Date(at).toISOString(),
      });
      if (result === 'accepted') return 'fixture-accepted';
      if (result === 'rejected') return 'fixture-rejected';
      return 'fixture-unconfirmed';
    } catch {
      return 'fixture-unconfirmed';
    }
  };
}

const now = Date.parse('2026-12-05T12:00:00Z');
const line = (code = 'manual-start-health-failed', offset = 0, id = 'worker-test-01') =>
  formatRuntimeEvent(id, code, new Date(now + offset));

test('S10B fixture is opt-in, scoped to owned failure events and fixed projected fields', () => {
  const calls = [];
  const send = fixturePolicy((channel, payload) => {
    calls.push({ channel, payload });
    return 'accepted';
  });
  assert.equal(send('telegram', line(), now, true), 'disabled');
  assert.equal(send('telegram', line(), now, false, true), 'disabled');
  assert.equal(send('other', line(), now, true, true), 'disabled');
  assert.equal(send('telegram', 'raw log token=fixture', now, true, true), 'ignored');
  assert.equal(send('telegram', line('manual-stop-completed'), now, true, true), 'ignored');
  const raw = JSON.parse(line());
  raw.message = 'fixture-secret';
  assert.equal(send('telegram', JSON.stringify(raw), now, true, true), 'fixture-accepted');
  assert.deepEqual(calls, [
    {
      channel: 'telegram',
      payload: {
        code: 'manual-start-health-failed',
        instanceId: 'worker-test-01',
        timestamp: new Date(now).toISOString(),
      },
    },
  ]);
});

test('S10B fixture deduplicates per channel, rejects stale events and limits attempts', () => {
  let calls = 0;
  const send = fixturePolicy(() => {
    calls++;
    return 'accepted';
  });
  assert.equal(send('telegram', line(), now, true, true), 'fixture-accepted');
  assert.equal(send('telegram', line(), now, true, true), 'duplicate');
  assert.equal(send('discord', line(), now, true, true), 'fixture-accepted');
  assert.equal(
    send('telegram', line('manual-stop-uncertain'), now, true, true),
    'fixture-accepted',
  );
  assert.equal(send('telegram', line(undefined, -1), now, true, true), 'fixture-accepted');
  assert.equal(send('telegram', line(undefined, -2), now, true, true), 'rate-limited');
  assert.equal(send('telegram', line(undefined, -maxAge), now, true, true), 'stale');
  assert.equal(send('telegram', line(undefined, 1), now, true, true), 'stale');
  assert.equal(send('telegram', line(undefined, -2), now + minute, true, true), 'fixture-accepted');
  assert.equal(send('telegram', line(), now + maxAge, true, true), 'stale');
  assert.equal(send('telegram', line(), now, true, true), 'invalid-clock');
  assert.equal(calls, 5);
});

test('S10B fixture distinguishes rejection and uncertainty without repeating attempts', () => {
  let calls = 0;
  const send = fixturePolicy(() => {
    calls++;
    if (calls === 1) throw new Error('fixture-secret');
    if (calls === 2) return 'rejected';
    return { status: 200 };
  });
  assert.equal(send('telegram', line(), now, true, true), 'fixture-unconfirmed');
  assert.equal(send('telegram', line(), now, true, true), 'duplicate');
  assert.equal(send('telegram', line(undefined, -1), now, true, true), 'fixture-rejected');
  assert.equal(send('telegram', line(undefined, -1), now, true, true), 'duplicate');
  assert.equal(send('telegram', line(undefined, -2), now, true, true), 'fixture-unconfirmed');
  assert.equal(calls, 3);
});
