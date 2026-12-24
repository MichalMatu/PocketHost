import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PythonReleaseHistory } from "@/app/projects/python/python-release-history"
import type { PythonProject } from "@/app/projects/python/python-project-client"

const active = "r-" + "a".repeat(32)
const saved = "r-" + "b".repeat(32)
const other = "r-" + "c".repeat(32)
const commit = "e".repeat(40)
const project: PythonProject = {
  schema: 1, id: "python-" + "d".repeat(32), kind: "python", name: "Python release fixture",
  createdAt: "2026-12-19T00:00:00Z", state: "stopped", port: 19400,
  activeRelease: active, candidateRelease: active, lastGoodRelease: active, previousGoodRelease: null, metrics: null,
}
const prefix = "/api/v1/python-projects/" + project.id + "/releases"
const release = (id: string) => ({
  id, repository: "fixture/python", commit, directory: "service",
  preparation: "prepared", profile: "debian12-arm64", initializationReviewed: false,
  source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null }, guestPackages: [],
})
const ok = (body: unknown) => ({ ok: true, json: async () => body })

afterEach(() => vi.unstubAllGlobals())

it.each([false, true])("retries only the same Python release after a read error (switch selection=%s)", async (switchSelection) => {
  let reads = 0
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(options?.method ?? "GET").toBe("GET")
    if (url === prefix) return ok({ project, releases: [active, saved, other] })
    if (url === prefix + "/" + saved) {
      if (++reads === 1) throw new Error("connection lost")
      if (switchSelection) await gate
      return ok({ release: release(saved) })
    }
    if (url === prefix + "/" + other) return ok({ release: { ...release(other), repository: "fixture/other" } })
    throw new Error("Unexpected URL " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  const onSelect = vi.fn()
  const onPrune = vi.fn()
  render(<PythonReleaseHistory project={project} token="" enabled selectionEnabled onSelect={onSelect} onPrune={onPrune} />)
  fireEvent.click(await screen.findByRole("button", { name: "Inspect " + saved }))
  await screen.findByText("Selected release unverified.")
  expect(screen.queryByRole("button", { name: "Select release" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Retry inspection of " + saved }))
  if (switchSelection) {
    await waitFor(() => expect(reads).toBe(2))
    fireEvent.click(screen.getByRole("button", { name: "Inspect " + other }))
    await screen.findByText("fixture/other · " + commit)
    await act(async () => { finish(); await gate })
    expect(screen.queryByText("fixture/python · " + commit)).toBeNull()
  } else {
    await screen.findByText("fixture/python · " + commit)
    expect(screen.getByText(saved, { exact: true })).toBeTruthy()
    expect(screen.queryByText("Selected release unverified.")).toBeNull()
  }
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    prefix, prefix + "/" + saved, prefix + "/" + saved,
    ...(switchSelection ? [prefix + "/" + other] : []),
  ])
  expect(onSelect).not.toHaveBeenCalled()
  expect(onPrune).not.toHaveBeenCalled()
})
