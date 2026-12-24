import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    <header>{onRefresh && <button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button>}</header>
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import PlatformPage from "@/app/settings/platform/page"

afterEach(() => vi.unstubAllGlobals())

describe("Service Autostart read-only boot observation", () => {
  it("ignores an older response after a newer Refresh has succeeded", async () => {
    const replies: Array<(response: { ok: boolean; json: () => Promise<unknown> }) => void> = []
    const fetcher = vi.fn((url: string, options?: RequestInit) => {
      expect(options?.method ?? "GET").toBe("GET")
      if (url === "/api/v1/termux-admin?mode=git-workspace") return Promise.resolve({ ok: false, json: async () => ({}) })
      expect(url).toBe("/api/v1/termux-admin?mode=service-boot")
      return new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => {
        replies.push(resolve)
      })
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><PlatformPage /></MemoryRouter>)

    await waitFor(() => expect(replies).toHaveLength(1))
    const refreshButton = screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement
    await waitFor(() => expect(refreshButton.disabled).toBe(false))
    expect(refreshButton.closest("header")).toBeTruthy()
    expect(screen.getAllByRole("button", { name: /Refresh/ })).toHaveLength(1)
    expect(screen.getByRole("heading", { level: 1 }).className).toBe("sr-only")
    expect(screen.getByRole("region", { name: "Termux Boot observation" }).getAttribute("data-slot")).toBe("card")
    expect(screen.queryByRole("region", { name: "Current A8 startup chain" })).toBeNull()
    fireEvent.click(refreshButton)
    await waitFor(() => expect(replies).toHaveLength(2))
    const bootCalls = fetcher.mock.calls.filter(call =>
      String(call[0]).includes("mode=service-boot"))
    expect(bootCalls).toHaveLength(2)
    expect(bootCalls[0]?.[1]?.signal?.aborted).toBe(true)

    const observation = {
      androidPermission: "not-verified",
      rebootReadback: "not-verified",
      checkedAt: "2026-11-18T22:00:00.000Z",
    }
    await act(async () => {
      replies[1]({ ok: true, json: async () => ({
        ...observation, state: "no-scripts", scriptCount: 0, ownerExecutableCount: 0,
      }) })
    })
    const card = within(screen.getByRole("region", { name: "Termux Boot observation" }))
    expect(card.getByText("No local boot scripts detected.")).toBeTruthy()
    expect(card.getByText("Automatic start after reboot has not been verified.")).toBeTruthy()
    const count = card.getByText("Local scripts: 0")
    expect(card.getByText("Owner-executable scripts: 0 / 0")).toBeTruthy()
    expect(card.getByRole("status").getAttribute("aria-busy")).toBe("false")
    expect(card.getByRole("status").textContent).toContain("Last observed:")

    // Simulate a server/transport that still delivers the cancelled first request.
    await act(async () => {
      replies[0]({ ok: true, json: async () => ({
        ...observation, state: "scripts-present", scriptCount: 3, ownerExecutableCount: 2,
      }) })
    })
    expect(card.getByText("Local scripts: 0")).toBe(count)
    expect(card.getByText("Owner-executable scripts: 0 / 0")).toBeTruthy()
    expect(card.queryByText("Local scripts: 3")).toBeNull()
    expect(card.queryByText("Owner-executable scripts: 2 / 3")).toBeNull()
    expect(card.getByRole("status").getAttribute("aria-busy")).toBe("false")
    expect(fetcher.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })
})
