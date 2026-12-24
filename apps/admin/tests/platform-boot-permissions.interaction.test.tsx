import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
// This page is tested in isolation; App provides the layout contexts in production.
vi.mock('@/components/layouts/base-layout', () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button aria-label="Refresh" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))

import PlatformPage from '@/app/settings/platform/page'

afterEach(() => vi.unstubAllGlobals())

const boot = {
  state: 'scripts-present',
  scriptCount: 3,
  ownerExecutableCount: 2,
  androidPermission: 'not-verified',
  rebootReadback: 'not-verified',
  checkedAt: '2026-11-16T21:00:00.000Z',
}

describe('Platform read-only Termux:Boot mode diagnostics', () => {
  it('shows owner-executable count without claiming Android startup', async () => {
    const fetcher = vi.fn(async (route: string) => ({
      ok: route.includes('mode=service-boot'),
      json: async () => boot,
    }))
    vi.stubGlobal('fetch', fetcher)
    render(<MemoryRouter><PlatformPage /></MemoryRouter>)
    const region = screen.getByRole('region', { name: 'Termux Boot observation' })
    const count = within(region).getByText('Owner-executable scripts: —')
    expect(region.querySelector('[data-content-loading]')).toBeNull()
    expect(await screen.findByText('Owner-executable scripts: 2 / 3')).toBe(count)
    expect(within(region).getByText('Local boot scripts detected.')).toBeTruthy()
    expect(within(region).getByText('Android boot permission and script ownership have not been verified.')).toBeTruthy()
    expect(within(region).getByText('Automatic start after reboot has not been verified.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Refresh' }).closest('header')).toBeTruthy()
    const navigation = screen.getByRole('navigation', { name: 'Termux sections' })
    expect(Array.from(navigation.querySelectorAll('a')).map(link => link.getAttribute('href'))).toEqual([
      '/packages', '/files', '/terminal', '/archives', '/project-backups', '/backups', '/settings/platform',
      '/termux/diagnostics', '/termux/diagnostics/processes',
    ])
    expect(navigation.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/settings/platform')
    for (const name of ['Configure LAN', 'Inspect SSH', 'Manage Runit']) {
      expect(screen.queryByRole('link', { name })).toBeNull()
    }
    expect(fetcher.mock.calls.every(call => call[1]?.method !== 'POST')).toBe(true)
  })

  it('keeps the boot snapshot mounted during refresh and discards it on failure', async () => {
    let finish!: (value: { ok: boolean }) => void
    const pending = new Promise<{ ok: boolean }>(resolve => { finish = resolve })
    let bootReads = 0
    vi.stubGlobal('fetch', vi.fn(async (route: string) => {
      if (!route.includes('mode=service-boot')) return { ok: false }
      bootReads += 1
      return bootReads === 1 ? { ok: true, json: async () => boot } : pending
    }))
    render(<MemoryRouter><PlatformPage /></MemoryRouter>)
    const card = within(screen.getByRole('region', { name: 'Termux Boot observation' }))
    const original = await card.findByText('Owner-executable scripts: 2 / 3')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(bootReads).toBe(2))
    expect(card.getByText('Owner-executable scripts: 2 / 3')).toBe(original)
    expect(card.getByRole('status').getAttribute('aria-busy')).toBe('true')
    await act(async () => { finish({ ok: false }) })
    const feedback = await card.findByText('Boot configuration unavailable.')
    expect(feedback.getAttribute('role')).toBe('status')
    expect(feedback.classList.contains('text-destructive')).toBe(false)
    expect(card.getByText('Owner-executable scripts: —')).toBe(original)
  })

  it('refuses impossible executable counts in an untrusted response', async () => {
    vi.stubGlobal('fetch', vi.fn(async (route: string) => ({
      ok: route.includes('mode=service-boot'),
      json: async () => ({ ...boot, ownerExecutableCount: 4 }),
    })))
    render(<MemoryRouter><PlatformPage /></MemoryRouter>)
    await screen.findByText('Boot configuration unavailable.')
    expect(screen.getByText('Owner-executable scripts: —')).toBeTruthy()
    expect(screen.queryByText('Owner-executable scripts: 4 / 3')).toBeNull()
  })
})

it('keeps Platform limited to boot and does not fetch GitHub account or checkout', async () => {
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => boot }))
  vi.stubGlobal('fetch', fetcher)
  render(<MemoryRouter><PlatformPage /></MemoryRouter>)
  await screen.findByText('Owner-executable scripts: 2 / 3')
  expect(screen.queryByLabelText('Fine-grained GitHub token')).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(1)
})
