import assert from 'node:assert/strict';
import test from 'node:test';
import { remoteOverviewSummary } from '../../src/modules/host/remote-panel-overview.ts';

test('protected overview projects only storage totals and aggregate service health', () => {
  const storage = { totalMiB: 4096, availableMiB: 1024, directory: '/synthetic/path' };
  const services = [
    { id: 'hidden-name', state: 'running' }, { id: 'other-hidden-name', state: 'stopped' },
    { id: 'third-hidden-name', state: 'unknown' },
  ];
  assert.deepEqual(remoteOverviewSummary(storage, services), {
    storage: { totalMiB: 4096, availableMiB: 1024 },
    services: { total: 3, running: 1, stopped: 1, unknown: 1 },
  });
  assert.deepEqual(remoteOverviewSummary(null, null), { storage: null, services: null });
});
