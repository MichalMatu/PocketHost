import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { PublicAccessPanel } from "@/components/public-access-panel"

const id = "site-" + "a".repeat(32)
const url = "https://demo.trycloudflare.com"
const originalCopy = Object.getOwnPropertyDescriptor(document, "execCommand")
afterEach(() => {
  vi.unstubAllGlobals()
  if (originalCopy) Object.defineProperty(document, "execCommand", originalCopy)
  else Reflect.deleteProperty(document, "execCommand")
  window.getSelection()?.removeAllRanges()
})

it("requires explicit publication intent, shows the assigned URL and supports unpublish", async () => {
  let state = { siteId: null as string | null, state: "stopped", url: null as string | null, reason: null }
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (init.method === "POST") {
      expect(init.headers).toEqual({ "X-PocketHost-Intent": "public-static" })
      state = path.endsWith("/unpublish-public") ? { ...state, state: "stopped", url: null } :
        { ...state, siteId: id, state: "url-assigned", url }
    }
    return { ok: true, json: async () => ({ publication: state }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><PublicAccessPanel siteId={id} running siteName="Demo" /></MemoryRouter>)
  const details = screen.getByText("Public access · Quick Tunnel").parentElement as HTMLDetailsElement
  // Opening schedules its own read; do not race that toggle with a manual refresh.
  details.open = true
  await screen.findByText("Not published")
  const publish = screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement
  await waitFor(() => expect(publish.disabled).toBe(false))
  expect(fetcher.mock.calls.map(call => call[1].method)).toEqual(["GET"])
  fireEvent.click(screen.getByRole("button", { name: "Refresh publication" }))
  await waitFor(() => expect(publish.disabled).toBe(false))
  expect(fetcher.mock.calls.map(call => call[1].method)).toEqual(["GET", "GET"])
  expect(screen.getByRole("button", { name: "Refresh publication" }).classList.contains("h-8")).toBe(true)
  expect(screen.queryByRole("link", { name: "Cloudflare settings" })).toBeNull()
  expect(fetcher.mock.calls.every(call => call[1].method === "GET")).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Publish to Internet" }))
  const dialog = await screen.findByRole("dialog", { name: "Publish to Internet" })
  expect(fetcher.mock.calls.every(call => call[1].method === "GET")).toBe(true)
  fireEvent.click(within(dialog).getByRole("button", { name: "Publish", exact: true }))
  expect((await screen.findByRole("link", { name: url })).getAttribute("href")).toBe(url)
  expect(screen.getByText("URL assigned · public reachability not verified")).toBeTruthy()
  expect(fetcher.mock.calls.filter(call => call[1].method === "POST").map(call => call[0])).toEqual([
    "/api/v1/sites/" + id + "/publish-public",
  ])
  const unpublish = screen.getByRole("button", { name: "Unpublish" }) as HTMLButtonElement
  await waitFor(() => expect(unpublish.disabled).toBe(false))
  fireEvent.click(unpublish)
  await waitFor(() => expect(screen.queryByRole("link", { name: url })).toBeNull())
  expect(fetcher.mock.calls.filter(call => call[1].method === "POST").map(call => call[0])).toEqual([
    "/api/v1/sites/" + id + "/publish-public",
    "/api/v1/sites/" + id + "/unpublish-public",
  ])
})

it("does not show an untrusted URL or allow publishing after an invalid read", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
    publication: { siteId: id, state: "url-assigned", url: "https://foreign.example", reason: null },
  }) })))
  render(<MemoryRouter><PublicAccessPanel siteId={id} running /></MemoryRouter>)
  const details = screen.getByText("Public access · Quick Tunnel").parentElement as HTMLDetailsElement
  // Opening schedules its own read; do not race that toggle with a manual refresh.
  details.open = true
  await screen.findByRole("alert")
  expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(true)
})

async function renderAssignedPublication() {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
    publication: { siteId: id, state: "url-assigned", url, reason: null },
  }) })))
  render(<MemoryRouter><PublicAccessPanel siteId={id} running /></MemoryRouter>)
  const details = screen.getByText("Public access · Quick Tunnel").parentElement as HTMLDetailsElement
  // Opening schedules its own read; do not race that toggle with a manual refresh.
  details.open = true
  await screen.findByRole("link", { name: url })
  await waitFor(() => expect((screen.getByRole("button", { name: "Refresh publication" }) as HTMLButtonElement).disabled).toBe(false))
}

it("copies the assigned URL with the Clipboard API when available", async () => {
  const writeText = vi.fn(async () => {})
  vi.stubGlobal("navigator", { clipboard: { writeText } })
  await renderAssignedPublication()
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }))
  await screen.findByText("Link copied.")
  expect(writeText).toHaveBeenCalledWith(url)
})

it("copies the selected visible URL on private HTTP without the Clipboard API", async () => {
  vi.stubGlobal("navigator", { clipboard: undefined })
  const copy = vi.fn(() => {
    expect(window.getSelection()?.toString()).toBe(url)
    return true
  })
  Object.defineProperty(document, "execCommand", { configurable: true, value: copy })
  await renderAssignedPublication()
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }))
  await screen.findByText("Link copied.")
  expect(copy).toHaveBeenCalledWith("copy")
})

it("selects the visible URL and gives manual instructions when copying is denied", async () => {
  const writeText = vi.fn(async () => { throw new Error("denied") })
  vi.stubGlobal("navigator", { clipboard: { writeText } })
  Object.defineProperty(document, "execCommand", { configurable: true, value: vi.fn(() => false) })
  await renderAssignedPublication()
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }))
  await screen.findByText("Address selected. Copy it manually (Ctrl+C or Cmd+C).")
  expect(window.getSelection()?.toString()).toBe(url)
  expect(screen.queryByText("Link copied.")).toBeNull()
})

it("renders dedicated publication controls without a disclosure or implicit request", async () => {
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    expect(path).toBe("/api/v1/sites/publication")
    expect(init.method).toBe("GET")
    return {
      ok: true, json: async () => ({
        publication: { siteId: null, state: "stopped", url: null, reason: null },
      }),
    }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><PublicAccessPanel standalone siteId={id} running /></MemoryRouter>)
  const heading = screen.getByRole("heading", { name: "Public access · Quick Tunnel" })
  const read = screen.getByRole("button", { name: "Refresh publication" })
  const publish = screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement
  expect(heading.closest('[data-slot="card"]')?.contains(publish)).toBe(true)
  expect(read.closest('[data-slot="card-action"]')).toBeTruthy()
  expect(heading.closest("details")).toBeNull()
  expect(publish.disabled).toBe(true)
  expect(fetcher).not.toHaveBeenCalled()
  fireEvent.click(read)
  await screen.findByText("Not published")
  expect(publish.disabled).toBe(false)
  expect(fetcher.mock.calls).toHaveLength(1)
  expect(fetcher.mock.calls[0][1].method).toBe("GET")
})

it("keeps the global publication view read-only and links to the owning website", async () => {
  const id = "site-" + "a".repeat(32)
  const requests = vi.fn(async (_input: RequestInfo | URL, options?: RequestInit) => {
    expect(options?.method).toBe("GET")
    return { ok: true, json: async () => ({ publication: { siteId: id, state: "url-assigned", url: "https://demo.trycloudflare.com", reason: null } }) }
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><PublicAccessPanel standalone /></MemoryRouter>)
  expect(requests).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Refresh publication" }))
  const link = await screen.findByRole("link", { name: "Open website publication" })
  expect(link.getAttribute("href")).toBe("/sites/" + id + "?tab=public-access")
  expect(screen.queryByRole("button", { name: "Unpublish" })).toBeNull()
  expect(requests).toHaveBeenCalledTimes(1)
})

it("uses one external refresh and no generic navigation for stopped publication", async () => {
  const requests = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.method).toBe("GET")
    return { ok: true, json: async () => ({ publication: { siteId: null, state: "stopped", url: null, reason: null } }) }
  })
  vi.stubGlobal("fetch", requests)
  const view = render(<MemoryRouter><PublicAccessPanel standalone refreshToken={0} /></MemoryRouter>)
  await screen.findByText("Not published")
  expect(requests).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole("button", { name: "Refresh publication" })).toBeNull()
  expect(screen.queryByRole("link", { name: "Manage static websites" })).toBeNull()
  view.rerender(<MemoryRouter><PublicAccessPanel standalone refreshToken={1} /></MemoryRouter>)
  await waitFor(() => expect(requests).toHaveBeenCalledTimes(2))
  await screen.findByText("Not published")
})

it("defers the managed site publication read until its tab is visible", async () => {
  const request = vi.fn(async () => ({ ok: true, json: async () => ({
    publication: { siteId: null, state: "stopped", url: null, reason: null },
  }) }))
  vi.stubGlobal("fetch", request)
  const view = render(<MemoryRouter><PublicAccessPanel standalone siteId={id} running refreshToken={0} visible={false} /></MemoryRouter>)
  expect(request).not.toHaveBeenCalled()
  view.rerender(<MemoryRouter><PublicAccessPanel standalone siteId={id} running refreshToken={1} visible /></MemoryRouter>)
  await screen.findByText("Not published")
  expect(request).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole("button", { name: "Refresh publication" })).toBeNull()
})

it("keeps one publication status slot while the next read is pending", async () => {
  let finish!: (value: { ok: boolean; json: () => Promise<unknown> }) => void
  let count = 0
  vi.stubGlobal("fetch", vi.fn(async () => {
    if (++count === 1) return { ok: true, json: async () => ({
      publication: { siteId: null, state: "stopped", url: null, reason: null },
    }) }
    return new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => { finish = resolve })
  }))
  const view = render(<MemoryRouter><PublicAccessPanel standalone refreshToken={0} /></MemoryRouter>)
  const status = await screen.findByText("Not published")
  view.rerender(<MemoryRouter><PublicAccessPanel standalone refreshToken={1} /></MemoryRouter>)
  await waitFor(() => expect(status.getAttribute("aria-busy")).toBe("true"))
  expect(screen.getByText("Checking publication…")).toBe(status)
  finish({ ok: true, json: async () => ({
    publication: { siteId: null, state: "stopped", url: null, reason: null },
  }) })
  await waitFor(() => expect(screen.getByText("Not published")).toBe(status))
})
