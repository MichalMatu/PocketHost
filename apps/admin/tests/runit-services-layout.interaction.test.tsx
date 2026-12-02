import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, composition, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; composition?: string
    onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    <header>{onRefresh && <button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button>}</header>
    <main data-composition={composition}>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import RunitServicesPage from "@/app/services/runit-page"

afterEach(() => vi.unstubAllGlobals())

describe("Runit route composition", () => {
  it("uses one toolbar refresh, blocks overlapping reads and keeps GET-only inventory", async () => {
    const replies: Array<(response: { ok: boolean; json: () => Promise<unknown> }) => void> = []
    const requests = vi.fn((url: string, options?: RequestInit) => {
      expect(url).toBe("/api/v1/termux-admin?mode=services")
      expect(options?.method).toBe("GET")
      return new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => replies.push(resolve))
    })
    vi.stubGlobal("fetch", requests)
    render(<MemoryRouter><RunitServicesPage /></MemoryRouter>)
    const refresh = screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement
    expect(refresh.closest("header")).toBeTruthy()
    expect(screen.getAllByRole("button", { name: /Refresh/ })).toHaveLength(1)
    expect(screen.getByRole("main").getAttribute("data-composition")).toBe("standard")
    expect(screen.getByRole("heading", { level: 1 }).className).toBe("sr-only")
    expect(screen.getByRole("heading", { level: 2, name: "Runit services" }).closest('[data-slot="card"]')).toBeTruthy()
    await waitFor(() => expect(replies).toHaveLength(1))
    expect(refresh.disabled).toBe(true)
    await act(async () => replies[0]({ ok: true, json: async () => ({ services: [], archived: [] }) }))
    await waitFor(() => expect(refresh.disabled).toBe(false))
    fireEvent.click(refresh)
    await waitFor(() => expect(replies).toHaveLength(2))
    expect(refresh.disabled).toBe(true)
    fireEvent.click(refresh)
    expect(replies).toHaveLength(2)
    await act(async () => replies[1]({ ok: false, json: async () => ({}) }))
    await screen.findByText("Runit unavailable")
    await waitFor(() => expect(refresh.disabled).toBe(false))
    expect(requests.mock.calls.every(call => call[1]?.method === "GET")).toBe(true)
  })
})
