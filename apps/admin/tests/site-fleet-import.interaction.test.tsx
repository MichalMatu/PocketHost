import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: {
    children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{children}</main>
  </>,
}))

import SitesPage from "@/app/sites/page"

const ID = "site-" + "a".repeat(32)
const RELEASE = "r-" + "b".repeat(32)

function makeStaticZip(name = "index.html"): File {
  const encoder = new TextEncoder()
  const filename = encoder.encode(name)
  const payload = encoder.encode("<!doctype html><title>ZIP fixture</title>")
  let checksum = 0xffffffff
  for (const byte of payload) {
    checksum ^= byte
    for (let bit = 0; bit < 8; bit++)
      checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0)
  }
  checksum = (checksum ^ 0xffffffff) >>> 0
  const centralOffset = 30 + filename.length + payload.length
  const centralLength = 46 + filename.length
  const bytes = new Uint8Array(centralOffset + centralLength + 22)
  const view = new DataView(bytes.buffer)
  const write16 = (offset: number, value: number) => view.setUint16(offset, value, true)
  const write32 = (offset: number, value: number) => view.setUint32(offset, value, true)
  write32(0, 0x04034b50)
  write16(4, 20)
  write16(6, 0x0800)
  write32(14, checksum)
  write32(18, payload.length)
  write32(22, payload.length)
  write16(26, filename.length)
  bytes.set(filename, 30)
  bytes.set(payload, 30 + filename.length)
  write32(centralOffset, 0x02014b50)
  write16(centralOffset + 4, 20)
  write16(centralOffset + 6, 20)
  write16(centralOffset + 8, 0x0800)
  write32(centralOffset + 16, checksum)
  write32(centralOffset + 20, payload.length)
  write32(centralOffset + 24, payload.length)
  write16(centralOffset + 28, filename.length)
  write32(centralOffset + 42, 0)
  bytes.set(filename, centralOffset + 46)
  const end = centralOffset + centralLength
  write32(end, 0x06054b50)
  write16(end + 8, 1)
  write16(end + 10, 1)
  write32(end + 12, centralLength)
  write32(end + 16, centralOffset)
  return new File([bytes], "first.zip", { type: "application/zip" })
}


function renderSites(route = "/sites/new") {
  return render(<MemoryRouter initialEntries={[route]}><SitesPage /></MemoryRouter>)
}

function project(state: "stopped" | "running" | "unknown" = "stopped", active = false) {
  return {
    id: ID,
    name: "My own site",
    kind: "static-site",
    state,
    port: 19080,
    activeRelease: active ? RELEASE : null,
    previousRelease: null,
    canRollback: false,
    pid: state === "running" ? 1234 : null,
    startTicks: state === "running" ? "55555" : null,
    fileCount: active ? 2 : 0,
    bytes: active ? 345 : 0,
    releases: active ? 1 : 0,
    memoryBytes: null,
    uptimeSeconds: state === "running" ? 12 : null,
    healthy: null,
    history: [],
  }
}

function withSites(initial: ReturnType<typeof project>[] = [], route = "/sites/new") {
  let sites = [...initial]
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/sites" && (!init?.method || init.method === "GET"))
      return { ok: true, json: async () => ({ sites }) }
    if (url === "/api/v1/sites/" && init?.method === "POST") {
      expect((init.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
      expect(JSON.parse(String(init.body)).name).toBe("My own site")
      const site = project()
      sites = [site]
      return { ok: true, json: async () => ({ site }) }
    }
    if (url === "/api/v1/sites/" + ID + "/files" && (!init?.method || init.method === "GET"))
      return { ok: true, json: async () => ({ files: [
        { name: "index.html", bytes: 120 }, { name: "css/main.css", bytes: 225 },
      ] }) }
    if (url.endsWith("/health"))
      return { ok: true, json: async () => ({ healthy: true }) }
    if (url.endsWith("/logs"))
      return { ok: true, json: async () => ({ logs: ["PocketHost owned H2 site listening"] }) }
    return { ok: false, status: 404, json: async () => ({ error: "not-found" }) }
  })
  vi.stubGlobal("fetch", fetchMock)
  renderSites(route)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

it.each([8, 63, 64])("uses the installed Static limit at %s existing sites", async count => {
  const user = userEvent.setup()
  const entries = Array.from({ length: count }, (_, i) => ({
    ...project(), id: "site-" + i.toString(16).padStart(32, "0"), name: "Site " + i, port: 19080 + i,
  }))
  const requests = withSites(entries)
  await screen.findByText(count + " of 64 sites")
  await user.type(screen.getByLabelText("Site name"), "Another site")
  expect((screen.getByRole("button", { name: "Create site" }) as HTMLButtonElement).disabled).toBe(count >= 64)
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0)
})


describe("H2 browser site-manager lifecycle", () => {
  it("definitively rejects an initial folder 400 without hiding verified inventory", async () => {
    const user = userEvent.setup()
    const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites: [] }) }
      if (url === "/api/v1/sites/import?name=My%20own%20site" && options?.method === "POST")
        return { ok: false, status: 400 }
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", requests)
    renderSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "folder")
    await user.upload(screen.getByLabelText("Folder"),
      new File(["<h1>Rejected by host</h1>"], "index.html"))
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/The site files were rejected/)
    expect(screen.getByText(/No static sites yet/)).toBeTruthy()
    expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  })

  it("clears an import without POST and requires a file before creating", async () => {
    const user = userEvent.setup()
    const requests = withSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    expect((screen.getByRole("combobox", { name: "Source" }) as HTMLSelectElement).value).toBe("empty")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    const zip = screen.getByLabelText("ZIP file") as HTMLInputElement
    const submit = screen.getByRole("button", { name: "Import and configure" }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(screen.queryByLabelText("Folder")).toBeNull()
    await user.upload(zip, makeStaticZip())
    expect(zip.files?.length).toBe(1)
    expect(submit.disabled).toBe(false)
    expect(screen.getByText(/Selected ZIP: first.zip/)).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "Clear selected import" }))
    expect(zip.files?.length).toBe(0)
    expect(submit.disabled).toBe(true)
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "folder")
    const folder = screen.getByLabelText("Folder") as HTMLInputElement
    expect(folder.hasAttribute("webkitdirectory")).toBe(true)
    await user.upload(folder, new File(["<h1>Hello</h1>"], "index.html"))
    expect(screen.getByText("Selected folder: 1 file")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "Clear selected import" }))
    expect(folder.files?.length).toBe(0)
    expect((screen.getByRole("button", { name: "Import and configure" }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole("button", { name: "Clear selected import" })).toBeNull()
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "empty")
    expect((screen.getByRole("button", { name: "Create site" }) as HTMLButtonElement).disabled).toBe(false)
    expect(requests.mock.calls.every(([, options]) => !options?.method)).toBe(true)
  })

  it("switches the import source without keeping hidden files or sending a POST", async () => {
    const user = userEvent.setup()
    const requests = withSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"), makeStaticZip())
    expect((screen.getByRole("button", { name: "Import and configure" }) as HTMLButtonElement).disabled).toBe(false)
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "folder")
    expect(screen.queryByLabelText("ZIP file")).toBeNull()
    await user.upload(screen.getByLabelText("Folder"), new File(["<h1>First</h1>"], "index.html"))
    expect((screen.getByRole("button", { name: "Import and configure" }) as HTMLButtonElement).disabled).toBe(false)
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    expect((screen.getByLabelText("ZIP file") as HTMLInputElement).files?.length).toBe(0)
    expect(screen.queryByLabelText("Folder")).toBeNull()
    expect((screen.getByRole("button", { name: "Import and configure" }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText("Site name") as HTMLInputElement).value).toBe("My own site")
    expect(requests.mock.calls.every(([, options]) => !options?.method)).toBe(true)
  })

  it("imports first ZIP with one POST and confirms new site identity and release", async () => {
    const user = userEvent.setup()
    let current: ReturnType<typeof project>[] = []
    const imported = {
      ...project("stopped", true),
      fileCount: 1,
      bytes: 23,
      releases: 1,
      history: [{ at: "2026-11-22T00:00:00.000Z", action: "publish", from: null, to: RELEASE }],
    }
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites/" + ID + "/files?configuration=1" && !options?.method)
        return { ok: true, json: async () => ({ release: RELEASE, templates: [] }) }
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites: current }) }
      if (url === "/api/v1/sites/import?name=My%20own%20site" && options?.method === "POST") {
        expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
        expect((options.headers as Record<string, string>)["Content-Type"]).toBe("application/zip")
        expect((options.body as File).name).toBe("first.zip")
        current = [imported]
        return { ok: true, json: async () => ({ site: imported }) }
      }
      if (url === "/api/v1/sites/" + ID && !options?.method)
        return { ok: true, json: async () => ({ site: current[0] }) }
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", calls)
    renderSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"),
      makeStaticZip())
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/created and ZIP published as its first immutable release/)
    const operations = calls.mock.calls
      .filter(([, options]) => options?.method)
      .map(([, options]) => options?.method)
    expect(operations).toEqual(["POST"])
    expect(calls.mock.calls.some(([url, options]) =>
      String(url) === "/api/v1/sites/" + ID && !options?.method)).toBe(true)
    expect(await screen.findByText("My own site")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Create site" })).toBeNull()
    await screen.findByText("No missing configuration templates detected.")
    expect((await screen.findByRole("button", { name: "Start website" }) as HTMLButtonElement).disabled).toBe(false)
  })

  it("rejects empty first-release ZIP before site creation", async () => {
    const user = userEvent.setup()
    const requests = withSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"),
      new File([], "empty.zip", { type: "application/zip" }))
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText("The selected ZIP is empty.")
    expect(requests.mock.calls.every(([, options]) => !options?.method)).toBe(true)
  })



  it("refuses initial ZIP without index.html before creating a site", async () => {
    const user = userEvent.setup()
    const calls = withSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"),
      makeStaticZip("readme.txt"))
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/ZIP needs a nonempty index.html/)
    expect(calls.mock.calls.every(([, options]) => !options?.method)).toBe(true)
    expect(screen.queryByText(ID)).toBeNull()
  })

  it("permits one containing folder when ZIP index.html is inside it", async () => {
    const user = userEvent.setup()
    let sites: ReturnType<typeof project>[] = []
    const released = {
      ...project("stopped", true),
      fileCount: 1,
      bytes: 23,
      releases: 1,
      history: [{ at: "2026-11-22T00:00:00.000Z", action: "publish", from: null, to: RELEASE }],
    }
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites }) }
      if (url === "/api/v1/sites/import?name=My%20own%20site" && options?.method === "POST") {
        sites = [released]
        return { ok: true, json: async () => ({ site: released }) }
      }
      if (url === "/api/v1/sites/" + ID && !options?.method)
        return { ok: true, json: async () => ({ site: sites[0] }) }
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", calls)
    renderSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"),
      makeStaticZip("dist/index.html"))
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/created and ZIP published as its first immutable release/)
    expect(calls.mock.calls.filter(([, options]) => options?.method).map(([, options]) => options?.method))
      .toEqual(["POST"])
    expect(screen.queryByText(/ZIP needs a nonempty index.html/)).toBeNull()
  })

  it("rejects a renamed non-ZIP before creating an empty site", async () => {
    const user = userEvent.setup()
    const calls = withSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"),
      new File(["This is plain text"], "renamed.zip", { type: "application/zip" }))
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/ZIP structure is invalid/)
    expect(calls.mock.calls.every(([, options]) => !options?.method)).toBe(true)
    expect(screen.queryByText(ID)).toBeNull()
  })

  it("does not create a site when initial ZIP is definitively rejected", async () => {
    const user = userEvent.setup()
    const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites: [] }) }
      if (url === "/api/v1/sites/import?name=My%20own%20site" && options?.method === "POST")
        return { ok: false, status: 400 }
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", requests)
    renderSites()
    await screen.findByText(/No static sites yet/)
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"), makeStaticZip())
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/The site files were rejected/)
    expect(screen.queryByText(ID)).toBeNull()
    expect(screen.getByText(/No static sites yet/)).toBeTruthy()
    expect(requests.mock.calls.filter(([, opts]) => opts?.method === "POST")).toHaveLength(1)
    expect(requests.mock.calls.filter(([, opts]) => opts?.method === "PUT")).toHaveLength(0)
  })

  it("hides stale site actions after an unconfirmed one-step initial ZIP import", async () => {
    const user = userEvent.setup()
    const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites: [project("stopped", true)] }) }
      if (url === "/api/v1/sites/import?name=My%20own%20site" && options?.method === "POST")
        return { ok: false, status: 503 }
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", requests)
    renderSites()
    await screen.findByText("1 of 64 sites")
    await user.type(screen.getByLabelText("Site name"), "My own site")
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
    await user.upload(screen.getByLabelText("ZIP file"), makeStaticZip())
    await user.click(screen.getByRole("button", { name: "Import and configure" }))
    await screen.findByText(/Create and ZIP import result unconfirmed/)
    expect(screen.queryByText("1 of 64 sites")).toBeNull()
    expect(screen.queryByRole("button", { name: /^Start$/ })).toBeNull()
    expect(requests.mock.calls.filter(([, opts]) => opts?.method === "POST")).toHaveLength(1)
  })

  it("sends exactly one Start POST when two clicks arrive before React rerenders", async () => {
    let completeStart!: (response: unknown) => void
    const firstPost = new Promise<unknown>(resolve => { completeStart = resolve })
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites: [project("stopped", true)] }) }
      if (url === "/api/v1/sites/" + ID + "/start" && options?.method === "POST")
        return firstPost
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", calls)
    renderSites("/sites/" + ID)
    await screen.findByText("My own site")
    const start = screen.getByRole("button", { name: /^Start$/ })
    act(() => {
      fireEvent.click(start)
      fireEvent.click(start)
    })
    expect(calls.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
    await act(async () => {
      completeStart({ ok: false, status: 503 })
      await firstPost
    })
    expect(await screen.findByText(/Write actions are paused for this site/)).toBeTruthy()
    expect(calls.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
    expect((screen.getByRole("button", { name: /^Start$/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("starts only the selected PocketHost-owned site through Hosting with explicit intent", async () => {
    const user = userEvent.setup()
    let current = project("stopped", true)
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites" && !options?.method)
        return { ok: true, json: async () => ({ sites: [current] }) }
      if (url === "/api/v1/sites/" + ID && !options?.method)
        return { ok: true, json: async () => ({ site: current }) }
      if (url === "/api/v1/sites/" + ID + "/start" && options?.method === "POST") {
        expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
        current = project("running", true)
        return { ok: true, json: async () => ({ site: current }) }
      }
      return { ok: false, status: 404, json: async () => ({ error: "not-found" }) }
    })
    vi.stubGlobal("fetch", calls)
    renderSites("/sites/" + ID)
    await screen.findByText("My own site")
    await user.click(screen.getByRole("button", { name: /^Start$/ }))
    await screen.findByText("Start completed.")
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
    expect(screen.getByRole("button", { name: /Stop/ })).toBeTruthy()
  })


  it("locks writes after uncertain mutation, keeps logs available, unlocks on explicit refresh", async () => {
    const user = userEvent.setup()
    let inventories = 0
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/sites/" + ID + "/files?configuration=1" && !options?.method)
        return { ok: true, json: async () => ({ release: RELEASE, templates: [] }) }
      if (url === "/api/v1/sites" && !options?.method) {
        inventories += 1
        return { ok: true, json: async () => ({ sites: [project("running", true)] }) }
      }
      if (url === "/api/v1/sites/" + ID + "/stop" && options?.method === "POST")
        return { ok: false, status: 503 }
      if (url === "/api/v1/sites/" + ID + "/logs" && !options?.method)
        return { ok: true, json: async () => ({ logs: ["read-only audit trail"] }) }
      throw new Error("Unexpected endpoint " + url)
    })
    vi.stubGlobal("fetch", calls)
    renderSites("/sites/" + ID)
    await screen.findByText("My own site")
    await user.click(screen.getByRole("button", { name: /^Stop$/ }))
    await user.click(within(await screen.findByRole("dialog", { name: "Stop site" })).getByRole("button", { name: "Stop" }))
    await screen.findByText(/Write actions are paused for this site/)
    expect((screen.getByRole("button", { name: /^Stop$/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: /^Restart$/ }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(await screen.findByRole("tab", { name: "Files" }))
    const source = await screen.findByRole("combobox", { name: "Source" })
    expect((source as HTMLButtonElement).disabled || source.getAttribute("aria-disabled") === "true").toBe(true)
    await user.click(await screen.findByRole("tab", { name: "Logs" }))
    await screen.findByText("read-only audit trail")
    expect(screen.queryByRole("button", { name: /Read logs|Refresh logs/ })).toBeNull()
    expect((screen.getByRole("button", { name: /^Stop$/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(inventories).toBe(1)
    await user.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(
      (screen.getByRole("button", { name: /^Stop$/ }) as HTMLButtonElement).disabled,
    ).toBe(false))
    expect(screen.queryByText(/Write actions are paused for this site/)).toBeNull()
    expect(calls.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  })

})

it.each(["running", "stopped"] as const)("imports and requests a LAN start once, then opens the same %s site", async state => {
  const user = userEvent.setup()
  let current: ReturnType<typeof project>[] = []
  const site = {
    ...project(state, true), fileCount: 1, bytes: 42, releases: 1,
    history: [{ at: "2026-11-22T00:00:00.000Z", action: "publish", from: null, to: RELEASE }],
  }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/sites/" + ID + "/files?configuration=1" && !options?.method)
      return { ok: true, json: async () => ({ release: RELEASE, templates: [] }) }
    if (url === "/api/v1/sites" && !options?.method)
      return { ok: true, json: async () => ({ sites: current }) }
    if (url === "/api/v1/sites/import?name=My%20own%20site" && options?.method === "POST") {
      const stopped = { ...site, state: "stopped" as const, pid: null, startTicks: null, uptimeSeconds: null }
      current = [stopped]
      return { ok: true, json: async () => ({ site: stopped }) }
    }
    if (url === "/api/v1/sites/" + ID + "/start" && options?.method === "POST") {
      expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
      current = [site]
      return { ok: true, json: async () => ({ site }) }
    }
    if (url === "/api/v1/sites/" + ID && !options?.method)
      return { ok: true, json: async () => ({ site: current[0] }) }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", calls)
  renderSites()
  await screen.findByText(/No static sites yet/)
  await user.type(screen.getByLabelText("Site name"), "My own site")
  await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "zip")
  await user.upload(screen.getByLabelText("ZIP file"), makeStaticZip())
  await user.click(screen.getByRole("button", { name: "Import and configure" }))
  await screen.findByText("No missing configuration templates detected.")
  const writes = () => calls.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => String(url))
  expect(writes()).toEqual(["/api/v1/sites/import?name=My%20own%20site"])
  await user.click(await screen.findByRole("button", { name: "Start website" }))
  if (state === "running") {
    await screen.findByText("Website ready")
    expect(await screen.findByRole("link", { name: "Open website" })).toBeTruthy()
  } else {
    await screen.findByText(/Site action result unconfirmed/)
    expect(screen.queryByRole("link", { name: "Open website" })).toBeNull()
  }
  expect(await screen.findByText("My own site")).toBeTruthy()
  expect(writes()).toEqual(["/api/v1/sites/import?name=My%20own%20site", "/api/v1/sites/" + ID + "/start"])
  expect(calls.mock.calls.some(([url, opts]) => String(url) === "/api/v1/sites/" + ID && !opts?.method)).toBe(true)
})
