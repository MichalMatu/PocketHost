import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { renderWithToast as render } from "./helpers/render-with-toast"
import { SiteDetailPanel } from "@/app/sites/site-detail-panel"
import type { FleetSite } from "@/lib/site-fleet-schema"

const source = { repository: "fixture/site", commit: "a".repeat(40), directory: "docs" }
vi.mock("@/app/settings/platform/github-account-panel", () => ({
  GitHubAccountPanel: ({ onSelectStatic }: { onSelectStatic: (source: unknown) => void }) =>
    <button onClick={() => onSelectStatic(source)}>Choose pinned website</button>,
}))
afterEach(() => vi.unstubAllGlobals())

const id = "site-" + "c".repeat(32)
const old = "r-" + "d".repeat(32)
const next = "r-" + "e".repeat(32)
const digest = "f".repeat(64)
const root = "/api/v1/sites/" + id
const site: FleetSite = {
  id, name: "Existing website", kind: "static-site", state: "stopped", port: 19080,
  activeRelease: old, previousRelease: null, canRollback: false, pid: null, startTicks: null,
  fileCount: 1, bytes: 42, releases: 1, memoryBytes: null, uptimeSeconds: null, healthy: null, history: [],
}
const updated: FleetSite = { ...site, activeRelease: next, previousRelease: old, canRollback: true, releases: 2 }
const send = (body: unknown) => ({ ok: true, json: async () => body })

it.each([false, true])("updates only the selected site with the reviewed commit (lost reply=%s)", async (lost) => {
  const calls = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/v1/termux-admin") return send({ selection: source, digest, files: [{ name: "index.html", bytes: 42 }], totalBytes: 42, excludedCount: 0 })
    if (url === root + "/files?configuration=1") {
      expect(init?.method ?? "GET").toBe("GET")
      return send({ release: old, templates: [] })
    }
    if (url === root + "/deploy-github") {
      expect(init?.method).toBe("POST")
      expect(JSON.parse(String(init?.body))).toEqual({ ...source, digest, expectedRelease: old, expectedState: "stopped" })
      if (lost) throw Error("No response")
      return send({ site: updated })
    }
    if (url === root) return send({ site: updated })
    throw Error("Unexpected request " + url)
  })
  const check = vi.fn()
  const changed = vi.fn(async () => {})
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><SiteDetailPanel site={site} tab="Files" onCheck={check} onChange={changed} onRemoved={vi.fn()} /></MemoryRouter>)
  const user = userEvent.setup()
  await user.click(screen.getByRole("combobox", { name: "Source" }))
  await user.click(await screen.findByRole("option", { name: "GitHub repository" }))
  fireEvent.click(screen.getByRole("button", { name: "Choose pinned website" }))
  const deploy = await screen.findByRole("button", { name: "Deploy reviewed release" })
  expect(screen.queryByRole("button", { name: "Import & start" })).toBeNull()
  expect(calls.mock.calls.filter(([url]) => url.startsWith("/api/v1/sites")).map(([url, init]) => [url, init?.method ?? "GET"])).toEqual([[root + "/files?configuration=1", "GET"]])
  fireEvent.click(deploy)
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Deploy GitHub release" })).getByRole("button", { name: "Cancel" }))
  expect(calls.mock.calls.filter(([url]) => url.endsWith("/deploy-github"))).toHaveLength(0)
  fireEvent.click(deploy)
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Deploy GitHub release" })).getByRole("button", { name: "Deploy" }))
  if (lost) {
    fireEvent.click(await screen.findByRole("button", { name: "Check website" }))
    expect(check).toHaveBeenCalledOnce()
    expect((deploy as HTMLButtonElement).disabled).toBe(true)
    expect(changed).not.toHaveBeenCalled()
  } else {
    await waitFor(() => expect(changed).toHaveBeenCalledOnce())
    expect(calls.mock.calls.filter(([url]) => url === root)).toHaveLength(1)
  }
  expect(calls.mock.calls.filter(([url]) => url === root + "/deploy-github")).toHaveLength(1)
  expect(calls.mock.calls.some(([url]) => /\/start$|\/import-github$/.test(url))).toBe(false)
})
