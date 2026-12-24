import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import { api, id, release, findStartButton, setup } from "./helpers/node-workspace-fixture"

afterEach(() => vi.unstubAllGlobals())

it("loads only active Node observation tabs and uses one master refresh", async () => {
  const requests = setup("/projects/" + id)
  const user = userEvent.setup()
  await waitFor(() => {
    const logs = screen.getByRole("tab", { name: "Logs" }) as HTMLButtonElement
    expect(logs.disabled).toBe(false)
    expect(logs.getAttribute("aria-disabled")).not.toBe("true")
  })
  const logReads = () => requests.mock.calls.filter(([url]) => String(url).endsWith("/logs")).length
  const trafficReads = () => requests.mock.calls.filter(([url]) => String(url).includes("/traffic?")).length
  expect(logReads()).toBe(0)
  expect(trafficReads()).toBe(0)
  await user.click(screen.getByRole("tab", { name: "Logs" }))
  await screen.findByText("owned node log")
  expect(screen.queryByRole("button", { name: "Refresh logs" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(logReads()).toBe(2))
  await user.click(screen.getByRole("tab", { name: "Traffic" }))
  await screen.findByText(/No collector snapshot/)
  expect(screen.queryByRole("button", { name: /Load traffic|Refresh traffic/ })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(trafficReads()).toBe(2))
  expect(logReads()).toBe(2)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("retains summary and locks actions during refresh", async () => {
  const delay = { gate: undefined as Promise<void> | undefined }
  let finish!: () => void
  const requests = setup("/projects/" + id + "?tab=traffic", release, async () => { await delay.gate })
  const user = userEvent.setup()
  const start = await findStartButton() as HTMLButtonElement
  const summary = screen.getByLabelText("Node runtime summary")
  const original = summary.textContent
  const before = requests.mock.calls.filter(([url]) => String(url).endsWith("/runtime")).length
  delay.gate = new Promise(resolve => { finish = resolve })
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(requests.mock.calls.filter(([url]) => String(url).endsWith("/runtime")).length).toBeGreaterThan(before))
  expect(screen.getByLabelText("Node runtime summary")).toBe(summary)
  expect(summary.textContent).toBe(original)
  expect(screen.getByRole("button", { name: "Start", exact: true })).toBe(start)
  expect(start.disabled).toBe(true)
  await user.click(start)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
  await act(async () => { finish() })
  await waitFor(() => expect(start.disabled).toBe(false))
  expect(summary.textContent).toBe(original)
})

it("reads diagnostics only in their workspace", async () => {
  const requests = setup("/projects/diagnostics")
  const user = userEvent.setup()
  await screen.findByText("Node: available · npm: 11.6.2")
  expect(await screen.findByText("Registry: 1 modules · 0 services")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Diagnostics" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Check Node tools" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Inspect hosting registries" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => {
    expect(requests.mock.calls.filter(call => String(call[0]).endsWith("/toolchain"))).toHaveLength(2)
    expect(requests.mock.calls.filter(call => String(call[0]).endsWith("/registry"))).toHaveLength(2)
  })
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("reads catalog runtime status without opening project diagnostics on entry and refresh", async () => {
  const requests = setup()
  const user = userEvent.setup()
  await screen.findByRole("link", { name: "Workspace demo" })
  expect(screen.queryByLabelText("Node hosting status")).toBeNull()
  const catalogPublication = api + "/publication"
  const publicationReads = () => requests.mock.calls.filter(([url]) => String(url) === catalogPublication)
  await waitFor(() => expect(publicationReads()).toHaveLength(1))
  await user.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(publicationReads()).toHaveLength(2))
  await waitFor(() => expect(requests.mock.calls.filter(([url]) => String(url) === api)).toHaveLength(2))
  const catalogRuntime = api + "/" + id + "/runtime"
  await waitFor(() => expect(requests.mock.calls.some(([url]) => String(url) === catalogRuntime)).toBe(true))
  const nodeReads = requests.mock.calls.map(([url]) => String(url)).filter(url => url.startsWith(api))
  expect(nodeReads.filter(url => url !== api && url !== catalogRuntime && url !== catalogPublication)).toEqual([])
  expect(requests.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true)
})

it("retains preparation while locking actions during refresh", async () => {
  const delay: { gate?: Promise<void> } = {}
  let finish!: () => void
  const requests = setup("/projects/" + id, "r-" + "c".repeat(32), async () => { await delay.gate })
  const start = await findStartButton() as HTMLButtonElement
  await userEvent.setup().click(screen.getByRole("tab", { name: "Deployments" }))
  const progress = screen.getByLabelText("Deployment progress")
  const priorProgress = progress.textContent
  const before = requests.mock.calls.filter(([url]) => String(url).endsWith("/runtime")).length
  delay.gate = new Promise(resolve => { finish = resolve })
  await userEvent.setup().click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(requests.mock.calls.filter(([url]) => String(url).endsWith("/runtime")).length).toBeGreaterThan(before))
  expect(screen.getByLabelText("Deployment progress")).toBe(progress)
  expect(progress.textContent).toBe(priorProgress)
  expect(progress.getAttribute("aria-busy")).toBe("true")
  expect(start.disabled).toBe(true)
  expect(screen.queryByRole("button", { name: "Open source" })).toBeNull()
  expect((screen.getByRole("button", { name: "Deploy update" }) as HTMLButtonElement).disabled).toBe(true)
  await act(async () => { finish() })
  await waitFor(() => expect(start.disabled).toBe(false))
  expect(progress.textContent).toBe(priorProgress)
  expect(progress.getAttribute("aria-busy")).toBe("false")
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("discards stale preparation after failed refresh", async () => {
  let fail = false
  const requests = setup("/projects/" + id, "r-" + "c".repeat(32), async () => { if (fail) throw new Error("offline") })
  await findStartButton()
  await userEvent.setup().click(screen.getByRole("tab", { name: "Deployments" }))
  expect(screen.getByLabelText("Deployment progress").textContent).toBe("Candidate ready to deploy.")
  fail = true
  await userEvent.setup().click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Unverified"))
  expect(screen.getByLabelText("Deployment progress").textContent).not.toBe("Candidate ready to deploy.")
  expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull()
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("uses the single route Refresh instead of a separate trusted-LAN review plan action", async () => {
  const requests = setup("/projects/" + id)
  await findStartButton()
  expect(screen.queryByRole("button", { name: "Review plan" })).toBeNull()
  expect(screen.getAllByRole("button", { name: "Refresh", exact: true })).toHaveLength(1)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("opens the Node public access deep link without starting a publication", async () => {
  const requests = setup("/projects/" + id + "?tab=public-access")
  await screen.findByText("Public Node.js hosting is not enabled on this panel.")
  expect(screen.getByRole("tab", { name: "Public access" }).getAttribute("aria-selected")).toBe("true")
  expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(true)
  expect(requests.mock.calls.filter(([url]) => String(url) === api + "/" + id + "/publication")).toHaveLength(1)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("offers the existing publication flow when enabled without automatically publishing on entry", async () => {
  const requests = setup("/projects/" + id, release, undefined, undefined, null, true)
  const user = userEvent.setup()
  await user.click(await findStartButton())
  await screen.findByRole("button", { name: "Stop", exact: true })
  await user.click(screen.getByRole("tab", { name: "Public access" }))
  const publish = await screen.findByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement
  await waitFor(() => expect(publish.disabled).toBe(false))
  const writes = (operation: string) => requests.mock.calls.filter(([url, options]) =>
    String(url).endsWith("/" + operation) && options?.method === "POST")
  expect(writes("publish-public")).toHaveLength(0)
  await user.click(publish)
  const dialog = await screen.findByRole("dialog", { name: "Publish to Internet" })
  expect(writes("publish-public")).toHaveLength(0)
  expect(dialog).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Publish", exact: true }))
  const link = await screen.findByRole("link", { name: "Open public site" })
  expect(link.getAttribute("href")).toBe("https://node-fixture.trycloudflare.com")
  expect(writes("publish-public")).toHaveLength(1)
  await user.click(screen.getByRole("button", { name: "Unpublish", exact: true }))
  await waitFor(() => expect(writes("unpublish-public")).toHaveLength(1))
  await waitFor(() => expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull())
})

it("preserves verified source and unsaved edits across tabs", async () => {
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const requests = setup("/projects/" + id + "?tab=source", release, undefined, undefined, null, false, () => gate)
  const user = userEvent.setup()
  await screen.findByText("Loading staged source…")
  expect(screen.queryByLabelText("server.mjs")).toBeNull()
  expect(screen.queryByText("Example — not deployed")).toBeNull()
  await act(async () => { finish() })
  await user.click(await screen.findByRole("button", { name: "Edit source files" }))
  const editor = await screen.findByLabelText("server.mjs") as HTMLTextAreaElement
  expect(editor.value).toBe("// verified staged source")
  await user.clear(editor)
  await user.type(editor, "// unsaved draft")
  await user.click(screen.getByRole("button", { name: "Close", exact: true }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit source files" })).toBeNull())
  await user.click(screen.getByRole("tab", { name: "Overview" }))
  await user.click(screen.getByRole("tab", { name: "Source" }))
  await user.click(screen.getByRole("button", { name: "Edit source files" }))
  expect(((await screen.findByLabelText("server.mjs")) as HTMLTextAreaElement).value).toBe("// unsaved draft")
  expect(requests.mock.calls.filter(([url]) => String(url).endsWith("/source"))).toHaveLength(1)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("reports failed source read without staging", async () => {
  const requests = setup("/projects/" + id + "?tab=source", release, undefined, undefined, null, false,
    async () => { throw new Error("offline") })
  await screen.findByText("Example — staged source could not be loaded")
  expect((screen.getByRole("button", { name: "Load staged source" }) as HTMLButtonElement).disabled).toBe(false)
  expect((screen.getByRole("button", { name: "Validate and stage source" }) as HTMLButtonElement).disabled).toBe(true)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("reads build reviews without executing code", async () => {
  const requests = setup("/projects/" + id)
  const user = userEvent.setup()
  await findStartButton()
  const reads = (suffix: string) => requests.mock.calls.filter(([url]) => String(url).endsWith(suffix)).length
  expect(reads("/dependency-review")).toBe(0)
  expect(reads("/build-review")).toBe(0)
  await user.click(screen.getByRole("tab", { name: "Dependencies & build" }))
  await screen.findByText("No dependency installation required.")
  await screen.findByText("No build required.")
  expect(reads("/dependency-review")).toBe(1)
  expect(reads("/build-review")).toBe(1)
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => {
    expect(reads("/dependency-review")).toBe(2)
    expect(reads("/build-review")).toBe(2)
  })
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("creates a full Node project backup only in the selected workspace", async () => {
  const requests = setup("/projects/" + id)
  const user = userEvent.setup()
  await findStartButton()
  expect(requests.mock.calls.some(([url]) => String(url).endsWith("/project-backups"))).toBe(false)
  await user.click(screen.getByRole("tab", { name: "Backups" }))
  await screen.findByText("No project backups")
  await user.click(screen.getByRole("button", { name: "Create backup" }))
  await screen.findByText("d".repeat(12))
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => String(url)))
    .toEqual([api + "/" + id + "/project-backups"])
  await user.click(await findStartButton())
  await screen.findByRole("button", { name: "Stop", exact: true })
  expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(true)
})

it.each(["running", "unavailable"] as const)("checks lost Node Start against the current project (%s)", async mode => {
  const requests = setup("/projects/" + id)
  const original = globalThis.fetch
  let lost = false
  let reads = 0
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === api + "/" + id + "/start" && options?.method === "POST") {
      await original(input, options)
      lost = true
      throw new TypeError("Synthetic lost Start reply after commit")
    }
    if (lost && url === api + "/" + id + "/runtime" && !options?.method) {
      reads++
      if (mode === "unavailable") return { ok: false, status: 503 }
    }
    return original(input, options)
  })
  const user = userEvent.setup()
  await user.click(await findStartButton())
  await screen.findByText("Start not confirmed. Refresh this project to check its current state and local address before trying again.")
  expect(reads).toBe(0)
  expect(screen.queryByRole("link", { name: /Open (application|local address)/ })).toBeNull()
  await user.click(await screen.findByRole("button", { name: "Check application" }))
  await waitFor(() => expect(reads).toBeGreaterThan(0))
  if (mode === "running") {
    await screen.findByRole("button", { name: "Stop", exact: true })
    const link = await screen.findByRole("link", { name: /Open (application|local address)/ })
    expect(link.getAttribute("href")).toBe("http://" + window.location.hostname + ":19300/")
  } else {
    await waitFor(() => expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Unverified"))
    expect(screen.queryByRole("link", { name: /Open (application|local address)/ })).toBeNull()
    expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull()
  }
  expect(requests.mock.calls.filter(([url, opts]) => String(url) === api + "/" + id + "/start" && opts?.method === "POST")).toHaveLength(1)
})
