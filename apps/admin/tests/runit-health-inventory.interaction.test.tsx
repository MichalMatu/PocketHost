import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
