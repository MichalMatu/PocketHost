import { afterEach, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TrafficPanel } from "@/components/traffic-panel"
import { parseTrafficResult } from "@/lib/traffic-analytics"

const id = "site-" + "a".repeat(32)
const node = "node-" + "b".repeat(32)
const at = 1764000000000
const response = (projectId: string, range: "24h" | "7d", current = true) => ({
  projectId, state: "available", current, persistedAt: at + 1000,
  summary: { range, from: at - (range === "24h" ? 23 : 167) * 3600000,
    observedAt: at + 2000, startedAt: at, lastAt: at + 1000,
    requests: 3, bytes: 128, rps: current ? .05 : null,
    statuses: [[200, 2], [404, 1]], topPaths: [["/health", 2], ["/missing", 1]], otherPaths: 0,
    history: [{ at, requests: 3, bytes: 128 }],
  },
})
const measuredResponse = (projectId: string, range: "24h" | "7d", samples = 2) => {
  const base = response(projectId, range)
  const latency = { samples, meanMs: samples ? 12 : null, maxMs: samples ? 40 : null }
  return { ...base, summary: { ...base.summary, latency,
    history: base.summary.history.map(bucket => ({ ...bucket, latency })) } }
}
afterEach(() => vi.unstubAllGlobals())

it("loads only after opening, displays real snapshot and changes range", async () => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true, json: async () => response(id, url.endsWith("7d") ? "7d" : "24h"),
  }))
  vi.stubGlobal("fetch", fetchMock)
  const user = userEvent.setup()
  render(<TrafficPanel projectId={id} kind="static" />)
  expect(fetchMock).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Show traffic" }))
  expect(await screen.findByText("128 B")).toBeTruthy()
  expect(screen.getByText("0.05")).toBeTruthy()
  expect(screen.getByText("/missing")).toBeTruthy()
  expect(screen.getByRole("img", { name: "HTTP requests per hour" })).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "7d" }))
  await screen.findByText("128 B")
  expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/v1/sites/" + id + "/traffic?range=7d")
})

it("shows missing and foreign snapshots without inventing zero traffic", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ projectId: node, state: "missing" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => response(id, "24h") })
    .mockResolvedValueOnce({ ok: true, json: async () => response(node, "24h", false) })
  vi.stubGlobal("fetch", fetchMock)
  const user = userEvent.setup()
  render(<TrafficPanel projectId={node} kind="node" />)
  await user.click(screen.getByRole("button", { name: "Show traffic" }))
  await screen.findByText(/No collector snapshot/)
  expect(screen.queryByText("RPS (60 s)")).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh traffic" }))
  const feedback = await screen.findByText("Traffic data unavailable.")
  expect(feedback.getAttribute("role")).toBe("status")
  expect(feedback.classList.contains("text-destructive")).toBe(false)
  expect(screen.queryByText("0.05")).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh traffic" }))
  expect(await screen.findAllByText("Not measured")).toHaveLength(3)
  expect(screen.getByText(/Historical snapshot/)).toBeTruthy()
})

it("automatically loads the dedicated traffic card and refreshes the selected range without local buttons", async () => {
  const fetcher = vi.fn(async (url: string) => ({
    ok: true, json: async () => response(id, url.endsWith("7d") ? "7d" : "24h"),
  }))
  vi.stubGlobal("fetch", fetcher)
  const user = userEvent.setup()
  const view = render(<TrafficPanel standalone projectId={id} kind="static" />)
  const heading = screen.getByRole("heading", { name: "Traffic Analytics" })
  const card = heading.closest('[data-slot="card"]')
  expect(card).toBeTruthy()
  for (const range of ["24h", "7d"]) {
    expect(screen.getByRole("button", { name: range }).classList.contains("h-8")).toBe(true)
  }
  await screen.findByText("128 B")
  expect(screen.queryByRole("button", { name: /Load traffic|Hide traffic|Refresh traffic/ })).toBeNull()
  await user.click(screen.getByRole("button", { name: "7d" }))
  await screen.findByText("128 B")
  view.rerender(<TrafficPanel standalone projectId={id} kind="static" refreshVersion={1} />)
  await screen.findByText("128 B")
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/sites/" + id + "/traffic?range=24h",
    "/api/v1/sites/" + id + "/traffic?range=7d",
    "/api/v1/sites/" + id + "/traffic?range=7d",
  ])
})

it("retains the same-range chart while refreshing and hides it on failed read", async () => {
  let finish!: (value: { ok: boolean; json: () => Promise<unknown> }) => void
  let count = 0
  const fetcher = vi.fn(async () => {
    if (++count === 1) return { ok: true, json: async () => response(id, "24h") }
    return new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => { finish = resolve })
  })
  vi.stubGlobal("fetch", fetcher)
  const view = render(<TrafficPanel standalone projectId={id} kind="static" />)
  const chart = await screen.findByRole("img", { name: "HTTP requests per hour" })
  view.rerender(<TrafficPanel standalone projectId={id} kind="static" refreshVersion={1} />)
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  expect(screen.getByRole("img", { name: "HTTP requests per hour" })).toBe(chart)
  expect(screen.getByText(/Previous snapshot; refreshing/)).toBeTruthy()
  await act(async () => { finish({ ok: false, json: async () => ({}) }) })
  const feedback = await screen.findByText("Traffic data unavailable.")
  expect(feedback.getAttribute("role")).toBe("status")
  expect(feedback.classList.contains("text-destructive")).toBe(false)
  expect(screen.queryByRole("img", { name: "HTTP requests per hour" })).toBeNull()
})

it("shows measured latency and partial coverage using the existing request and range", async () => {
  const fetcher = vi.fn(async (url: string) => ({
    ok: true, json: async () => measuredResponse(id, url.endsWith("7d") ? "7d" : "24h", url.endsWith("7d") ? 0 : 2),
  }))
  vi.stubGlobal("fetch", fetcher)
  const user = userEvent.setup()
  render(<TrafficPanel standalone projectId={id} kind="static" />)
  expect(await screen.findByText("12 ms")).toBeTruthy()
  expect(screen.getByText("40 ms")).toBeTruthy()
  expect(screen.getByText("2 / 3")).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "7d" }))
  expect(await screen.findByText("0 / 3")).toBeTruthy()
  expect(screen.getAllByText("Not measured")).toHaveLength(2)
  expect(screen.queryByText("0 ms")).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it("accepts legacy snapshots and genuine measured zero without inventing samples", () => {
  const legacy = parseTrafficResult(response(id, "24h"), id, "24h")
  expect(legacy.state === "available" && legacy.summary.latency).toEqual({ samples: 0, meanMs: null, maxMs: null })
  const measured = measuredResponse(id, "24h")
  const zero = { samples: 2, meanMs: 0, maxMs: 0 }
  measured.summary.latency = zero
  measured.summary.history[0]!.latency = zero
  const parsed = parseTrafficResult(measured, id, "24h")
  expect(parsed.state === "available" && parsed.summary.latency).toEqual(zero)
})

it("rejects contradictory latency values and inconsistent hourly coverage", () => {
  for (const invalid of [
    { samples: 4, meanMs: 12, maxMs: 40 },
    { samples: 0, meanMs: 0, maxMs: 0 },
    { samples: 2, meanMs: null, maxMs: 40 },
    { samples: 2, meanMs: 41, maxMs: 40 },
    { samples: 2, meanMs: -1, maxMs: 40 },
    { samples: 2, meanMs: 12, maxMs: 3_600_001 },
    { samples: 1, meanMs: 12, maxMs: 40 },
    { samples: 2, meanMs: 12, maxMs: 41 },
  ]) {
    const data = measuredResponse(id, "24h")
    data.summary.latency = invalid
    expect(() => parseTrafficResult(data, id, "24h")).toThrow()
  }
  const data = measuredResponse(id, "24h")
  data.summary.history[0]!.latency = { samples: 2, meanMs: null, maxMs: null }
  expect(() => parseTrafficResult(data, id, "24h")).toThrow()
})

it("uses the same traffic panel for Python LAN snapshots and distinguishes missing history", async () => {
  const python = "python-" + "c".repeat(32)
  const fetcher = vi.fn(async (url: string) => ({
    ok: true, json: async () => url.endsWith("7d") ? measuredResponse(python, "7d") : { projectId: python, state: "missing" },
  }))
  vi.stubGlobal("fetch", fetcher)
  const user = userEvent.setup()
  render(<TrafficPanel standalone projectId={python} kind="python" />)
  await screen.findByText(/Open the application using its LAN link/)
  await user.click(screen.getByRole("button", { name: "7d" }))
  expect(await screen.findByText("12 ms")).toBeTruthy()
  expect(screen.getByText(/Current LAN proxy snapshot/)).toBeTruthy()
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/python-projects/" + python + "/traffic?range=24h",
    "/api/v1/python-projects/" + python + "/traffic?range=7d",
  ])
})
