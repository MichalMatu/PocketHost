import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { appendWorkerInspection, type WorkerInspectionHistory } from '@/app/termux/runit-inspection-history';
import type { RunitHealth } from '@/app/termux/runit-health-contract';
import { RunitServiceActions } from '@/app/termux/runit-service-actions';

afterEach(() => vi.unstubAllGlobals());

describe('S4 verified standalone worker inventory', () => {
  it('hides Health/Recovery actions for delegated or non-attested services', async () => {
    const get = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        services: [
          {
            name: 'project-worker', registered: true, protected: false,
            control: 'delegated', identity: 'verified', state: 'stopped', enabled: false,
            identityReason: 'run-sha-attested',
          },
          {
            name: 'changed-worker', registered: false, protected: true,
            control: 'read-only', identity: 'changed', state: 'unknown', enabled: null,
            identityReason: 'run-script-changed', template: 'heartbeat-worker-v1',
          },
          {
            name: 'healthy-worker', registered: true, protected: false,
            control: 'standalone', identity: 'verified', state: 'stopped', enabled: false,
            identityReason: 'run-sha-attested', template: 'heartbeat-worker-v1',
          },
        ], archived: [],
      }),
    }));
    vi.stubGlobal('fetch', get);
    render(<MemoryRouter><RunitServiceActions mode="combined" /></MemoryRouter>);
    await screen.findByText('healthy-worker');
    expect(screen.getByText('project-worker')).toBeTruthy();
    expect(screen.getByText('changed-worker')).toBeTruthy();
    expect(screen.queryByText('Manage project-worker')).toBeNull();
    expect(screen.queryByText('Manage changed-worker')).toBeNull();
    fireEvent.click(screen.getByText('Manage healthy-worker'));
    expect(within(screen.getByText('Manage healthy-worker').closest('details')!).getByRole('button', { name: 'Inspect health' })).toBeTruthy();
    expect(get.mock.calls).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Inspect health' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Review recovery' })).toHaveLength(1);
  });

  it('offers a safe route to create a stopped worker when none are attested', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ services: [], archived: [] }),
    })));
    render(<MemoryRouter><RunitServiceActions mode="combined" /></MemoryRouter>);
    await screen.findByText('No discoverable runit services.');
    expect(screen.getByRole('button', { name: 'Add Service' }).closest('[data-slot="card-action"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add Service' }).classList.contains('h-8')).toBe(true);
    expect(screen.getByRole('button', { name: 'Refresh services' }).classList.contains('h-8')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Inspect all workers' })).toBeNull();
  });
});

it('records only accepted manual worker inspections, separates process from readiness, and clears on refresh', async () => {
  const worker = {
    name: 'sample-worker', registered: true, protected: false,
    control: 'standalone', identity: 'verified', identityReason: 'run-sha-attested',
    template: 'heartbeat-worker-v1', state: 'stopped', enabled: false,
  };
  let reads = 0;
  const requests = vi.fn(async (url: string, options?: RequestInit) => ({
    ok: options?.method !== 'POST',
    json: async () => {
      if (!url.includes('mode=service-health&name=')) return { services: [worker], archived: [] };
      reads++;
      return {
        name: reads === 3 ? 'foreign-worker' : worker.name, identity: 'verified',
        observed: reads === 2 ? 'unknown' : 'stopped', readiness: 'not-verified',
        process: { status: reads === 2 ? 'unverified' : 'stopped', pid: null, uptimeSeconds: null, startTicks: null },
        heartbeat: { mode: 'disabled', status: 'disabled', staleAfterSeconds: null, lastOutputAt: null },
        autostart: false, logEvidence: 'no-log', lastLogWriteAt: null,
        checkedAt: new Date().toISOString(),
      };
    },
  }));
  vi.stubGlobal('fetch', requests);
  render(<MemoryRouter><RunitServiceActions mode="combined" /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Manage sample-worker'));
  expect(reads).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Inspect health' }));
  fireEvent.click(await screen.findByText('Worker inspections (1/20)'));
  expect(screen.getByLabelText('Worker inspection counts').textContent).toContain('Stopped: 1');
  fireEvent.click(screen.getByRole('button', { name: 'Inspect health' }));
  await screen.findByText('Worker inspections (2/20)');
  expect(screen.getByLabelText('Worker inspection counts').textContent).toContain('Unknown: 1');
  expect(screen.getByLabelText('Manual worker inspection history').textContent).toMatch(/\d+ ms check/);
  fireEvent.click(screen.getByRole('button', { name: 'Inspect health' }));
  await screen.findByText('Health observation refused or unavailable; do not infer readiness.');
  expect(screen.getByText('Worker inspections (2/20)')).toBeTruthy();
  expect(reads).toBe(3);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh services' }));
  await screen.findByText('Manage sample-worker');
  expect(screen.queryByText('Worker inspections (2/20)')).toBeNull();
  expect(requests.mock.calls.every(([, options]) => options?.method !== 'POST')).toBe(true);
});

it('bounds worker inspection history and does not mix worker identities', () => {
  const health: RunitHealth = {
    name: 'sample-worker', identity: 'verified', observed: 'stopped', readiness: 'not-verified',
    process: { status: 'stopped', pid: null, uptimeSeconds: null, startTicks: null },
    heartbeat: { mode: 'disabled', status: 'disabled', staleAfterSeconds: null, lastOutputAt: null },
    autostart: false, logEvidence: 'no-log', lastLogWriteAt: null,
    checkedAt: '2026-12-05T12:00:00Z',
  };
  let history: WorkerInspectionHistory | null = null;
  for (let i = 0; i < 25; i++) history = appendWorkerInspection(history, health, i);
  expect(history?.samples).toHaveLength(20);
  expect(history?.samples[0]?.elapsedMs).toBe(5);
  expect(appendWorkerInspection(history, { ...health, name: 'other-worker' }, 1).samples).toHaveLength(1);
});
