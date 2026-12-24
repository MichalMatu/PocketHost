import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { GitHubStaticImport } from "@/app/hosting/github-static-import"

const source = { repository: "fixture/website", commit: "a".repeat(40), directory: "docs" }
const digest = "b".repeat(64)
const id = "site-" + "c".repeat(32)
const site = {
  id, name: "website", kind: "static-site", state: "stopped", port: 19080,
  activeRelease: "r-" + "e".repeat(32), previousRelease: null, canRollback: false,
  pid: null, startTicks: null, fileCount: 1, bytes: 42, releases: 1,
  memoryBytes: null, uptimeSeconds: null, healthy: null, history: [],
}
const goodReview = {
  selection: source, digest, files: [{ name: "index.html", bytes: 42 }], totalBytes: 42, excludedCount: 1,
}

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } })
}
afterEach(() => vi.unstubAllGlobals())

it("reviews only pinned metadata, imports stopped and continues to configuration", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(response(goodReview))
    .mockResolvedValueOnce(response({ site }, 201))
    .mockResolvedValueOnce(response({ sites: [site] }))
    .mockResolvedValueOnce(response({ site }))
  vi.stubGlobal("fetch", request)
  const created = vi.fn()
  render(<MemoryRouter><GitHubStaticImport source={source} onBack={vi.fn()} onCreated={created} /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Import and configure" })
  expect(request).toHaveBeenCalledTimes(1)
  expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
    action: "github-account", name: "review-static", path: source.repository, destination: source.commit, root: source.directory,
  })
  expect(created).not.toHaveBeenCalled()
  fireEvent.click(button)
  await waitFor(() => expect(created).toHaveBeenCalledWith(id, expect.stringContaining("Review configuration before starting"), false))
  const writes = request.mock.calls.filter(call => call[0] === "/api/v1/sites/import-github")
  expect(writes).toHaveLength(1)
  expect(writes[0]?.[1]?.headers).toMatchObject({ "X-PocketHost-Intent": "owned-sites" })
  expect(JSON.parse(String(writes[0]?.[1]?.body))).toEqual({ name: "website", ...source, digest, start: false })
})

it("refuses a stale review and prevents retry after an unconfirmed mutation", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(response({ ...goodReview, selection: { ...source, commit: "d".repeat(40) } }))
    .mockResolvedValueOnce(response(goodReview))
    .mockRejectedValueOnce(Error("fixture no confirmed reply"))
  vi.stubGlobal("fetch", request)
  const created = vi.fn()
  render(<MemoryRouter><GitHubStaticImport source={source} onBack={vi.fn()} onCreated={created} /></MemoryRouter>)
  expect(await screen.findByRole("alert")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Import and configure" })).toBeNull()
  fireEvent.click(await screen.findByRole("button", { name: "Retry review" }))
  fireEvent.click(await screen.findByRole("button", { name: "Import and configure" }))
  expect(await screen.findByRole("link", { name: "Check Static websites" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Import and configure" })).toBeNull()
  expect(created).not.toHaveBeenCalled()
  expect(request.mock.calls.filter(call => call[0] === "/api/v1/sites/import-github")).toHaveLength(1)
})

it("explains a source directory that requires built static output without creating a site", async () => {
  const request = vi.fn().mockResolvedValueOnce(response({error:"operation-failed-or-refused", reason:"static-output-required"},409))
  vi.stubGlobal("fetch", request)
  const created = vi.fn()
  render(<MemoryRouter><GitHubStaticImport source={source} onBack={vi.fn()} onCreated={created} /></MemoryRouter>)
  expect((await screen.findByRole("alert")).textContent).toContain("generated output directory")
  expect(screen.getByRole("link", {name:"Import built website"}).getAttribute("href")).toBe("/sites/new")
  expect(screen.queryByRole("button", {name:"Import and configure"})).toBeNull()
  expect(request).toHaveBeenCalledTimes(1)
  expect(created).not.toHaveBeenCalled()
})
