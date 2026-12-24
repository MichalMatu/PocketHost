import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import { afterEach, expect, it, vi } from "vitest"
import { MemoryRouter, useLocation } from "react-router-dom"
import { StaticPublicAccessPanel } from "@/app/sites/static-public-access-panel"
import { PageReadContext } from "@/contexts/page-read-context"

const id = "site-" + "a".repeat(32)
const other = "site-" + "b".repeat(32)
const url = "https://demo.trycloudflare.com"
const otherUrl = "https://second.trycloudflare.com"
const stopped = { siteId: id, state: "stopped", url: null, reason: null }
const starting = { ...stopped, state: "starting" }
const assigned = { ...stopped, state: "url-assigned", url }
const reply = (publication: object) => ({ ok: true, json: async () => ({ publication }) })
const originalCopy = Object.getOwnPropertyDescriptor(document, "execCommand")
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  if (originalCopy) Object.defineProperty(document, "execCommand", originalCopy)
  else Reflect.deleteProperty(document, "execCommand")
  window.getSelection()?.removeAllRanges()
})

function site(visible = true, refreshToken = 0) {
  return <MemoryRouter><StaticPublicAccessPanel siteId={id} siteName="Orbit" running visible={visible} refreshToken={refreshToken} /></MemoryRouter>
}

it.each([
  ["site", "site", "/api/v1/sites"],
  ["node", "node", "/api/v1/node-projects"],
  ["python", "python", "/api/v1/python-projects"],
] as const)("separates local startup from Internet publication for %s", async (kind, prefix, api) => {
  const siteId = prefix + "-" + "8".repeat(32)
  const data = { publication: { ...stopped, siteId }, ...(kind === "site" ? {} : { enabled: true }) }
  const requests = vi.fn(async (route: string, init?: RequestInit) => {
    expect(route).toBe(api + "/" + siteId + "/publication")
    expect(init?.method ?? "GET").toBe("GET")
    return { ok: true, json: async () => data }
  })
  const nodeRead = vi.fn(async (route: string, method?: "POST") => {
    expect(route).toBe(api + "/" + siteId + "/publication")
    expect(method).toBeUndefined()
    return data
  })
  vi.stubGlobal("fetch", requests)
  const view = (running: boolean) => <MemoryRouter><StaticPublicAccessPanel
    kind={kind} siteId={siteId} siteName="Local fixture" running={running} nodeRead={nodeRead} /></MemoryRouter>
  const mounted = render(view(false))
  const hint = await screen.findByText("The project must be running locally before publishing. Starting it does not make it public.")
  const publish = screen.getByRole<HTMLButtonElement>("button", { name: "Publish to Internet" })
  expect(publish.disabled).toBe(true)
  expect(publish.getAttribute("aria-describedby")).toBe(hint.id)
  mounted.rerender(view(true))
  expect(publish.disabled).toBe(false)
  expect(screen.queryByText("The project must be running locally before publishing. Starting it does not make it public.")).toBeNull()
  expect(requests.mock.calls.length + nodeRead.mock.calls.length).toBe(1)
})

it("keeps local availability separate from an already assigned public address", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => reply({ ...assigned, reason: "public-https-unconfirmed" })))
  render(<MemoryRouter><StaticPublicAccessPanel siteId={id} siteName="Orbit" running={false} /></MemoryRouter>)
  await screen.findByText("The local project is not confirmed running. A public address does not mean the project is serving.")
  expect(screen.getByText("URL assigned · public HTTPS not confirmed")).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Unpublish" }).disabled).toBe(false)
})

it("shows inline write progress and keeps the originating button until each write settles", async () => {
  let publication: object = stopped
  let finish: ((value: ReturnType<typeof reply>) => void) | undefined
  const requests = vi.fn(async (_path: string, init: RequestInit) => {
    if (init.method === "POST") return new Promise<ReturnType<typeof reply>>(resolve => { finish = resolve })
    return reply(publication)
  })
  const register = vi.fn(() => vi.fn())
  vi.stubGlobal("fetch", requests)
  render(<PageReadContext.Provider value={register}>{site()}</PageReadContext.Provider>)
  const publish = await screen.findByRole<HTMLButtonElement>("button", { name: "Publish to Internet" })
  await waitFor(() => expect(publish.disabled).toBe(false))
  const reads = register.mock.calls.length
  fireEvent.click(publish)
  const dialog = await screen.findByRole("dialog")
  fireEvent.click(within(dialog).getByRole("button", { name: "Publish", exact: true }))
  await waitFor(() => expect(publish.disabled).toBe(true))
  const progress = document.querySelector("[data-refresh-status]")
  expect(progress?.getAttribute("aria-busy")).toBe("true")
  expect(progress?.textContent).toBe("Publishing to Internet…")
  expect(screen.getByRole("button", { name: "Publish to Internet" })).toBe(publish)
  expect(screen.queryByRole("button", { name: "Unpublish" })).toBeNull()
  publication = { ...assigned, reason: "public-https-verified" }
  await act(async () => { finish?.(reply(publication)) })
  expect(progress?.getAttribute("aria-busy")).toBe("false")
  expect(progress?.textContent).toBe("Public HTTPS verified")
  const unpublish = screen.getByRole<HTMLButtonElement>("button", { name: "Unpublish" })
  fireEvent.click(unpublish)
  expect(unpublish.disabled).toBe(true)
  expect(progress?.getAttribute("aria-busy")).toBe("true")
  expect(progress?.textContent).toBe("Removing public access…")
  await act(async () => { finish?.(reply(stopped)) })
  expect(progress?.getAttribute("aria-busy")).toBe("false")
  expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Publish to Internet" }).disabled).toBe(false)
  expect(requests.mock.calls.map(call => call[1].method)).toEqual(["GET", "POST", "POST"])
  expect(register).toHaveBeenCalledTimes(reads)
})

it("polls only the selected site after explicit publish, then stops at the assigned URL", async () => {
  vi.useFakeTimers()
  let state: typeof stopped | typeof assigned = stopped
  const requests = vi.fn(async (path: string, init: RequestInit) => {
    expect(path).toBe("/api/v1/sites/" + id + (init.method === "POST" ? "/publish-public" : "/publication"))
    if (init.method === "POST") {
      expect(init.headers).toEqual({ "X-PocketHost-Intent": "public-static" })
      state = starting
    } else if (state.state === "starting") {
      state = assigned
    }
    return reply(state)
  })
  vi.stubGlobal("fetch", requests)
  await act(async () => { render(site()) })
  expect(screen.queryByText("Not published")).toBeNull()
  expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(false)
  expect(requests).toHaveBeenCalledTimes(1)
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Publish to Internet" })) })
  expect(requests).toHaveBeenCalledTimes(1)
  const dialog = screen.getByRole("dialog", { name: "Publish to Internet" })
  expect(within(dialog).getByText(/active release of Orbit/)).toBeTruthy()
  await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Publish", exact: true })) })
  expect(screen.getByText("Starting tunnel…")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Publish to Internet" })).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByRole("link", { name: "Open public site" }).getAttribute("href")).toBe(url)
  expect(screen.getByText("URL assigned · public reachability not verified")).toBeTruthy()
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(requests.mock.calls.map(call => call[1].method)).toEqual(["GET", "POST", "GET"])
})

it("stops polling when the tab is hidden and checks again on return", async () => {
  vi.useFakeTimers()
  const requests = vi.fn(async () => reply(starting))
  vi.stubGlobal("fetch", requests)
  const view = render(site(false))
  await act(async () => {})
  expect(requests).not.toHaveBeenCalled()
  await act(async () => { view.rerender(site(true)) })
  expect(requests).toHaveBeenCalledTimes(1)
  await act(async () => { view.rerender(site(false)) })
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(requests).toHaveBeenCalledTimes(1)
  await act(async () => { view.rerender(site(true)) })
  expect(requests).toHaveBeenCalledTimes(2)
  view.unmount()
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(requests).toHaveBeenCalledTimes(2)
})

it("bounds polling if startup never settles and does not issue another write", async () => {
  vi.useFakeTimers()
  const requests = vi.fn(async (_path: string, init: RequestInit) => {
    expect(init.method).toBe("GET")
    return reply(starting)
  })
  vi.stubGlobal("fetch", requests)
  await act(async () => { render(site()) })
  for (let i = 0; i < 76; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByRole("alert").textContent).toContain("Publication status not confirmed")
  const count = requests.mock.calls.length
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(requests).toHaveBeenCalledTimes(count)
  expect((screen.getByRole("button", { name: "Unpublish" }) as HTMLButtonElement).disabled).toBe(true)
})

it("unpublishes only the selected site and hides obsolete actions", async () => {
  const requests = vi.fn(async (_path: string, init: RequestInit) => reply(init.method === "POST" ? stopped : assigned))
  vi.stubGlobal("fetch", requests)
  render(site())
  await screen.findByRole("link", { name: "Open public site" })
  expect(screen.queryByRole("button", { name: "Publish to Internet" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Unpublish" }))
  await waitFor(() => expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(false))
  expect(screen.queryByText("Not published")).toBeNull()
  expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull()
  expect(requests.mock.calls.filter(call => call[1].method === "POST").map(call => call[0])).toEqual([
    "/api/v1/sites/" + id + "/unpublish-public",
  ])
})

it.each([
  { ...assigned, siteId: other },
  { ...assigned, url: "https://foreign.example" },
])("rejects a mismatched identity or untrusted address", async publication => {
  vi.stubGlobal("fetch", vi.fn(async () => reply(publication)))
  render(site())
  await screen.findByRole("alert")
  expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull()
  expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(true)
})

it("lists independent publications in the read-only Cloudflare overview", async () => {
  const requests = vi.fn(async (path: string, init: RequestInit) => {
    expect(path).toBe("/api/v1/sites/publications")
    expect(init.method).toBe("GET")
    return { ok: true, json: async () => ({
      limit: 8, publications: [
        { ...assigned, siteName: "Orbit" },
        { ...assigned, siteId: other, siteName: "Between", url: otherUrl },
      ],
    }) }
  })
  vi.stubGlobal("fetch", requests)
  function CurrentLocation() {
    const location = useLocation()
    return <output aria-label="Current location">{location.pathname + location.search}</output>
  }
  render(<MemoryRouter><StaticPublicAccessPanel /><CurrentLocation /></MemoryRouter>)
  await screen.findByText("2 of 8 active publications")
  expect(screen.getByText(url)).toBeTruthy()
  expect(screen.getByText(otherUrl)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Manage publication for Between" }))
  expect(screen.getByLabelText("Current location").textContent).toBe("/sites/" + other + "?tab=public-access")
  expect(screen.queryByRole("button", { name: "Unpublish" })).toBeNull()
  expect(requests).toHaveBeenCalledTimes(1)
})

it("retains the visible-address copy fallback on private HTTP", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => reply(assigned)))
  const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
  const copy = vi.fn(() => true)
  let selectedAddress: string | undefined
  copy.mockImplementation(() => {
    selectedAddress = window.getSelection()?.toString()
    return true
  })
  Object.defineProperty(document, "execCommand", { configurable: true, value: copy })
  try {
    await act(async () => { render(site()) })
    await screen.findByText(url)
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })) })
    expect(copy).toHaveBeenCalledWith("copy")
    expect(selectedAddress).toBe(url)
    const feedback = await screen.findByText("Link copied.")
    expect(feedback.closest('[data-slot="toast"]')).toBeTruthy()
    expect(feedback.closest('[data-slot="card"]')).toBeNull()
  } finally {
    if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard)
    else Reflect.deleteProperty(navigator, "clipboard")
  }
})

it("checks again using the existing page refresh, not an extra refresh button", async () => {
  const requests = vi.fn(async () => reply(stopped))
  vi.stubGlobal("fetch", requests)
  const view = render(site())
  await waitFor(() => expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(false))
  expect(screen.queryByText("Not published")).toBeNull()
  view.rerender(site(true, 1))
  await waitFor(() => expect(requests).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole("button", { name: "Refresh publication" })).toBeNull()
})

it.each([
  ["public-https-verified", "Public HTTPS verified"],
  ["public-https-unconfirmed", "URL assigned · public HTTPS not confirmed"],
])("distinguishes confirmed and unconfirmed public reachability", async (reason, label) => {
  vi.stubGlobal("fetch", vi.fn(async () => reply({ ...assigned, reason })))
  render(site())
  await screen.findByText(label)
  expect(screen.getByRole("link", { name: "Open public site" }).getAttribute("href")).toBe(url)
})

it("keeps polling silent and lets Unpublish supersede a pending GET", async () => {
  vi.useFakeTimers()
  let completePoll: ((value: ReturnType<typeof reply>) => void) | undefined
  let pollSignal: AbortSignal | undefined
  let reads = 0
  const requests = vi.fn(async (_path: string, init: RequestInit) => {
    if (init.method === "POST") return reply(stopped)
    if (++reads === 1) return reply(starting)
    pollSignal = init.signal ?? undefined
    return new Promise<ReturnType<typeof reply>>(resolve => { completePoll = resolve })
  })
  const unregister = vi.fn()
  const register = vi.fn(() => unregister)
  vi.stubGlobal("fetch", requests)
  await act(async () => { render(<PageReadContext.Provider value={register}>{site()}</PageReadContext.Provider>) })
  const button = screen.getByRole("button", { name: "Unpublish" }) as HTMLButtonElement
  expect(button.disabled).toBe(false)
  const foregroundReads = register.mock.calls.length
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(typeof completePoll).toBe("function")
  expect(button.disabled).toBe(false)
  expect(register).toHaveBeenCalledTimes(foregroundReads)
  expect(screen.getByText("Starting tunnel…").closest("[data-refresh-status]")?.getAttribute("aria-busy")).toBe("false")
  expect(document.querySelector("[data-refresh-status] .motion-safe\\:animate-spin")).toBeNull()
  await act(async () => { fireEvent.click(button) })
  expect(pollSignal?.aborted).toBe(true)
  expect(screen.queryByText("Not published")).toBeNull()
  expect(screen.getByRole("button", { name: "Publish to Internet" })).toBeTruthy()
  await act(async () => { completePoll?.(reply(assigned)) })
  expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull()
  expect(requests.mock.calls.map(call => call[1].method)).toEqual(["GET", "GET", "POST"])
})

it("cancels public publication without sending a POST", async () => {
  const requests = vi.fn(async () => reply(stopped))
  vi.stubGlobal("fetch", requests)
  render(site())
  const publish = await screen.findByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement
  await waitFor(() => expect(publish.disabled).toBe(false))
  fireEvent.click(publish)
  const dialog = await screen.findByRole("dialog", { name: "Publish to Internet" })
  expect(requests).toHaveBeenCalledTimes(1)
  await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" })) })
  expect(requests).toHaveBeenCalledTimes(1)
})

it("shows the assigned URL before HTTPS settles and keeps actions mounted during quiet verification", async () => {
  vi.useFakeTimers()
  let publication = { ...starting, reason: "waiting-public-url" } as object
  const requests = vi.fn(async (_path: string, init: RequestInit) => {
    expect(init.method).toBe("GET")
    return reply(publication)
  })
  const register = vi.fn(() => vi.fn())
  vi.stubGlobal("fetch", requests)
  await act(async () => { render(<PageReadContext.Provider value={register}>{site()}</PageReadContext.Provider>) })
  expect(screen.getByText("Waiting for public URL…")).toBeTruthy()
  publication = { ...assigned, reason: "public-https-checking" }
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByText("URL assigned · Verifying HTTPS…")).toBeTruthy()
  const link = screen.getByRole("link", { name: "Open public site" })
  const unpublish = screen.getByRole("button", { name: "Unpublish" }) as HTMLButtonElement
  const address = screen.getByText(url)
  const reads = register.mock.calls.length
  expect(link.getAttribute("href")).toBe(url)
  expect(unpublish.disabled).toBe(false)
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByRole("link", { name: "Open public site" })).toBe(link)
  expect(screen.getByRole("button", { name: "Unpublish" })).toBe(unpublish)
  expect(unpublish.disabled).toBe(false)
  expect(register).toHaveBeenCalledTimes(reads)
  publication = { ...assigned, reason: "public-https-unconfirmed" }
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByText("URL assigned · public HTTPS not confirmed")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Open public site" })).toBe(link)
  expect(screen.getByText(url)).toBe(address)
  const count = requests.mock.calls.length
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(requests).toHaveBeenCalledTimes(count)
})

it("uses the owner-gated Node transport and keeps publish disabled until enabled", async () => {
  const nodeId = "node-" + "a".repeat(32)
  const publication = { ...stopped, siteId: nodeId }
  const read = vi.fn(async () => ({ publication, enabled: false }))
  render(<MemoryRouter><StaticPublicAccessPanel kind="node" siteId={nodeId} siteName="Node fixture"
    nodeRead={read} running /></MemoryRouter>)
  await screen.findByText("Public Node.js hosting is not enabled on this panel.")
  expect(read).toHaveBeenCalledWith("/api/v1/node-projects/" + nodeId + "/publication", undefined, undefined)
  expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(true)
  expect(read).toHaveBeenCalledTimes(1)
})

it("requires explicit confirmation and uses approved Node publication mutations", async () => {
  const nodeId = "node-" + "a".repeat(32)
  const publication = { ...stopped, siteId: nodeId }
  const read = vi.fn(async (_url: string, method?: "POST") => ({
    publication: method ? { ...publication, state: "url-assigned", url, reason: "public-https-verified" } : publication,
    enabled: true,
  }))
  render(<MemoryRouter><StaticPublicAccessPanel kind="node" siteId={nodeId} siteName="Node fixture"
    nodeRead={read} running /></MemoryRouter>)
  const button = screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement
  await waitFor(() => expect(button.disabled).toBe(false))
  fireEvent.click(button)
  expect(read).toHaveBeenCalledTimes(1)
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publish", exact: true }))
  await screen.findByText("Public HTTPS verified")
  expect(read).toHaveBeenLastCalledWith("/api/v1/node-projects/" + nodeId + "/publish-public", "POST", { approved: true })
  expect(screen.getByRole("link", { name: "Open public site" }).getAttribute("href")).toBe(url)
})

it("reads Node inventory independently and navigates to the matching project", async () => {
  const nodeId = "node-" + "b".repeat(32)
  const read = vi.fn(async () => ({ publications: [{ ...assigned, siteId: nodeId }], limit: 8, enabled: true }))
  function CurrentLocation() {
    const location = useLocation()
    return <output aria-label="Current location">{location.pathname + location.search}</output>
  }
  render(<MemoryRouter><StaticPublicAccessPanel kind="node" nodeRead={read} /><CurrentLocation /></MemoryRouter>)
  await screen.findByText("1 of 8 active publications")
  expect(read).toHaveBeenCalledWith("/api/v1/node-projects/publication", undefined, undefined)
  fireEvent.click(screen.getByRole("button", { name: "Manage publication for " + nodeId }))
  expect(screen.getByLabelText("Current location").textContent).toBe("/projects/" + nodeId + "?tab=public-access")
})

it("uses the same Public access panel for owner-approved Python publish and unpublish", async () => {
  const pythonId = "python-" + "a".repeat(32)
  let publication: object = { ...stopped, siteId: pythonId }
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (init.method === "POST") {
      expect(init.headers).toMatchObject({ "X-PocketHost-Intent": "owned-python-project", "X-PocketHost-Node-Owner": "fixture-token" })
      expect(JSON.parse(String(init.body))).toEqual({ approved: true })
      publication = path.endsWith("/unpublish-public") ? { ...stopped, siteId: pythonId }
        : { ...assigned, siteId: pythonId, reason: "public-https-verified" }
    }
    return { ok: true, json: async () => ({ publication, enabled: true }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><StaticPublicAccessPanel kind="python" siteId={pythonId} siteName="Python fixture"
    pythonToken="fixture-token" running /></MemoryRouter>)
  const button = screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement
  await waitFor(() => expect(button.disabled).toBe(false))
  fireEvent.click(button)
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publish", exact: true }))
  await screen.findByText("Public HTTPS verified")
  expect(screen.getByRole("link", { name: "Open public site" }).getAttribute("href")).toBe(url)
  fireEvent.click(screen.getByRole("button", { name: "Unpublish" }))
  await waitFor(() => expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull())
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
    "/api/v1/python-projects/" + pythonId + "/publication",
    "/api/v1/python-projects/" + pythonId + "/publish-public",
    "/api/v1/python-projects/" + pythonId + "/unpublish-public",
  ])
})

it("replaces a pending publication read when returning to the same tab", async () => {
  let finishOld!: (result: ReturnType<typeof reply>) => void
  const old = new Promise<ReturnType<typeof reply>>(resolve => { finishOld = resolve })
  const requests = vi.fn(async (_path: string, init?: RequestInit) => {
    void _path
    expect(init?.method).toBe("GET")
    return requests.mock.calls.length === 1 ? old : reply(assigned)
  })
  vi.stubGlobal("fetch", requests)
  const view = render(site())
  await waitFor(() => expect(requests).toHaveBeenCalledTimes(1))
  view.rerender(site(false))
  expect(requests.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  view.rerender(site(true))
  await screen.findByText(url)
  await act(async () => { finishOld(reply({ ...assigned, url: otherUrl })) })
  expect(screen.queryByText(otherUrl)).toBeNull()
  expect(screen.getByText(url)).toBeTruthy()
  expect(requests).toHaveBeenCalledTimes(2)
})

it("does not cancel or replay a publication write when the view changes", async () => {
  let finish!: (result: ReturnType<typeof reply>) => void
  const pendingWrite = new Promise<ReturnType<typeof reply>>(resolve => { finish = resolve })
  const requests = vi.fn(async (_path: string, init?: RequestInit) => {
    void _path
    return init?.method === "POST" ? pendingWrite : reply(stopped)
  })
  vi.stubGlobal("fetch", requests)
  const view = render(site())
  const publish = await screen.findByRole<HTMLButtonElement>("button", { name: "Publish to Internet" })
  await waitFor(() => expect(publish.disabled).toBe(false))
  fireEvent.click(publish)
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publish", exact: true }))
  await waitFor(() => expect(requests.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1))
  view.rerender(site(false))
  expect(requests.mock.calls.find(([, init]) => init?.method === "POST")?.[1]?.signal?.aborted).toBe(false)
  view.rerender(site(true))
  await act(async () => { finish(reply(assigned)) })
  await screen.findByText(url)
  expect(requests.mock.calls.map(([, options]) => options?.method)).toEqual(["GET", "POST"])
})
