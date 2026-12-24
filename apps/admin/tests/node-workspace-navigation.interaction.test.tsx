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

it("shows the initial Overview while keeping unverified runtime actions locked until inspection settles", async () => {
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const requests = setup("/projects/" + id, release, () => gate)
  await waitFor(() => expect(requests.mock.calls.some(([url]) => String(url).endsWith("/runtime"))).toBe(true))
  const summary = screen.getByLabelText("Node runtime summary")
  expect(summary.textContent).toContain("Unverified")
  expect(summary.textContent).toContain("Port: Unknown")
  expect(summary.closest("[data-node-summary-row]")?.getAttribute("aria-busy")).toBe("true")
  const readingActions = screen.getByLabelText("Reading runtime actions")
  expect(readingActions.getAttribute("aria-busy")).toBe("true")
  const buttons = Array.from(readingActions.querySelectorAll("button"))
  expect(buttons).toHaveLength(4)
  expect(buttons.every(button => button.disabled || button.getAttribute("aria-disabled") === "true")).toBe(true)
  expect(screen.getAllByRole("tab").every(tab => tab.getAttribute("aria-disabled") === "true" || tab.hasAttribute("disabled"))).toBe(true)
  expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull()
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
  expect(screen.queryByRole("button", { name: "Deploy selected release" })).toBeNull()
  expect(screen.queryByText("Execution unavailable; review runtime permissions.")).toBeNull()
  expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true)
  await act(async () => { finish() })
  const start = await findStartButton()
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Port: 19300")
  expect(screen.queryByText("Loading application…")).toBeNull()
  expect(screen.queryByLabelText("Reading runtime actions")).toBeNull()
  expect(screen.getByLabelText("Node runtime summary").closest("[data-node-summary-row]")?.getAttribute("aria-busy")).toBe("false")
  expect((start as HTMLButtonElement).disabled).toBe(false)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("reopens a project from the list while its old deep-link inspection is still pending", async () => {
  let finishOldRead!: () => void
  const oldRead = new Promise<void>(resolve => { finishOldRead = resolve })
  const readTrace: string[] = []
  let phase = "deep link"
  const requests = setup("/projects/" + id + "?tab=source", release, async () => {
    const read = readTrace.length + 1
    const port = phase === "deep link" ? 19301 : phase === "back to list" ? 19302 : 19300
    const owner = new Error().stack?.split("\n").filter(line =>
      /use-node-project-controller|node-catalog|use-node-project-inspection|node-projects-page/.test(line),
    ).map(line => line.trim().replace(/^.*\//, "")).slice(0, 5).join(",")
    readTrace.push(phase + "#" + read + ":" + (owner || "owner not in stack"))
    if (read === 1) await oldRead
    return port
  })
  const user = userEvent.setup()
  await waitFor(() => expect(readTrace).toHaveLength(1))
  expect(screen.queryByRole("tab", { name: "Source" })).toBeNull()
  phase = "back to list"
  await user.click(screen.getByRole("button", { name: "Applications" }))
  phase = "reopen"
  await user.click(await screen.findByRole("link", { name: "Workspace demo" }))
  await findStartButton()
  const summary = () => screen.getByLabelText("Node runtime summary")
  expect(summary().textContent).toContain("Port: 19300")
  await act(async () => { finishOldRead() })
  expect(summary().textContent).toContain("Port: 19300")
  expect(summary().textContent).not.toContain("Port: 19301")
  expect(summary().closest("[data-node-summary-row]")?.getAttribute("aria-busy")).toBe("false")
  expect(requests.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true)
  expect(readTrace.map(entry => entry.split("#")[0]), "runtime reads: " + readTrace.join(" | ")).toEqual([
    "deep link",
    "back to list",
    "reopen",
  ])
  const fullInspections = requests.mock.calls.filter(([url]) => String(url) === api + "/" + id + "/plan")
  expect(fullInspections).toHaveLength(2)
})

it("ends initial loading on a failed runtime read without presenting a known port or execution permission", async () => {
  const requests = setup("/projects/" + id, release, async () => { throw new Error("offline") })
  await screen.findByText("Owning Node project unavailable. Refresh before any action.")
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Unverified")
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Port: Unknown")
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Source configured")
  expect(screen.queryByText("Update pending")).toBeNull()
  expect(screen.queryByText("Loading application…")).toBeNull()
  expect(screen.queryByText("Execution unavailable; review runtime permissions.")).toBeNull()
  expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull()
  expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("separates the catalog, create screen and application workspace tabs", async () => {
  setup()
  const user = userEvent.setup()
  await screen.findByRole("link", { name: "Workspace demo" })
  expect(screen.queryByLabelText("Project name")).toBeNull()
  const catalog = screen.getByRole("region", { name: "Node.js applications" })
  expect(catalog.contains(screen.getByRole("button", { name: "Add application" }))).toBe(true)
  expect(screen.getByRole("heading", { level: 1 }).classList.contains("sr-only")).toBe(true)
  expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Add application" }))
  await screen.findByRole("heading", { name: "Add Node.js application" })
  expect(screen.getByLabelText("Project name")).toBeTruthy()
  const create = screen.getByRole("region", { name: "Create Node.js project" })
  expect(create.contains(screen.getByLabelText("Project name"))).toBe(true)
  expect(create.contains(screen.getByRole("button", { name: "Applications" }))).toBe(true)
  expect(screen.getByRole("heading", { level: 1 }).classList.contains("sr-only")).toBe(true)
  expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  expect(screen.queryByRole("link", { name: "Workspace demo" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Applications" }))
  const row = await screen.findByRole("link", { name: "Workspace demo" })
  expect(row.getAttribute("href")).toBe("/projects/" + id)
  row.focus()
  await user.keyboard("{Enter}")
  await findStartButton()
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Workspace demo" })))
  expect(screen.queryByRole("button", { name: "Applications" })).toBeNull()
  const summary = screen.getByLabelText("Node runtime summary")
  const actions = screen.getByRole("region", { name: "Node runtime actions" })
  const summaryRow = summary.closest("[data-node-summary-row]")
  expect(summaryRow?.classList.contains("space-y-4")).toBe(true)
  expect(summary.nextElementSibling).toBe(actions)
  expect(actions.contains(screen.getByRole("button", { name: "Start", exact: true }))).toBe(true)
  expect(screen.queryByRole("button", { name: "Rollback", exact: true })).toBeNull()
  const sections = screen.getByRole("tablist", { name: "Application sections" })
  expect(sections.classList.contains("group-data-horizontal/tabs:h-auto")).toBe(true)
  expect(sections.getAttribute("data-variant")).toBe("default")
  expect(sections.closest("[data-project-workspace]")?.firstElementChild).toBe(sections)
  expect(sections.nextElementSibling?.getAttribute("data-slot")).toBe("card")
  expect(sections.nextElementSibling?.contains(screen.getByRole("heading", { name: "Workspace demo" }))).toBe(true)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  expect(screen.getAllByRole("tab")).toHaveLength(10)
  expect(screen.queryByLabelText("Project name")).toBeNull()
  expect(screen.queryByRole("button", { name: "Archive project" })).toBeNull()
  await user.click(screen.getByRole("tab", { name: "Source" }))
  await user.selectOptions(await screen.findByRole("combobox", { name: "Source", exact: true }), "github")
  expect(screen.getByLabelText("Public GitHub repository")).toBeTruthy()
  await user.click(screen.getByRole("tab", { name: "Dependencies & build" }))
  const deps = await screen.findByRole("heading", { name: "Dependencies", exact: true })
  const build = screen.getByRole("heading", { name: "Build", exact: true })
  expect(deps.closest('[data-slot="card"]')).not.toBe(build.closest('[data-slot="card"]'))
  expect(screen.getByRole("button", { name: "Install dependencies" }).closest('[data-slot="card"]')).toBe(deps.closest('[data-slot="card"]'))
  expect(screen.getByRole("button", { name: "Build" }).closest('[data-slot="card"]')).toBe(build.closest('[data-slot="card"]'))
  expect(document.querySelector('details[data-testid="node-advanced-setup"]')).toBeNull()
  expect(screen.queryByRole("heading", { name: "Technical details" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Check Node build syntax" }))
  expect(build.closest('[data-slot="card"]')?.contains(await screen.findByText(/Candidate syntax: syntax-valid/))).toBe(true)
  await user.click(screen.getByRole("tab", { name: "Deployments" }))
  expect(await screen.findByRole("heading", { name: "Releases" })).toBeTruthy()
  expect(screen.getByRole("tabpanel").classList.contains("md:space-y-6")).toBe(true)
  expect((screen.getByRole("button", { name: "Rollback", exact: true }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByRole("heading", { name: "Rollback approval" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Refresh releases" })).toBeNull()
  await user.click(screen.getByRole("tab", { name: "Settings" }))
  expect(screen.queryByLabelText("Public GitHub repository")).toBeNull()
  expect((await screen.findByRole("button", { name: "Archive project" })).closest("section")?.matches(".border")).toBe(false)
})

it("creates a Node draft once and opens Source without deploying", async () => {
  const requests = setup("/projects/new")
  const original = requests.getMockImplementation()!
  const project = { id, name: "New fixture", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
    previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-25T12:00:00Z" }
  let created = false
  requests.mockImplementation(async (url, options) => {
    const endpoint = String(url)
    const ok = (value: unknown) => ({ ok: true, json: async () => value })
    if (endpoint === api + "/" && options?.method === "POST") {
      expect(created).toBe(false)
      expect(JSON.parse(String(options.body))).toEqual({ name: project.name })
      created = true
      return ok({ project })
    }
    if (endpoint === api) return ok({ accessMode: "trusted-lan", projects: created ? [project] : [] })
    if (endpoint === api + "/" + id + "/runtime") return ok({ executionEnabled: true, runtime: {
      state: "not-provisioned", desired: "stopped", port: null, lanPort: null, activeRelease: null,
      lastGoodRelease: null, previousGoodRelease: null, history: [],
    } })
    return original(url, options)
  })
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText("Project name"), project.name)
  const create = screen.getByRole("button", { name: "Create project" })
  await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false))
  await user.click(create)
  await screen.findByRole("heading", { name: project.name }, { timeout: 5000 })
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([api + "/"])
})

it("rolls back directly on trusted LAN without a redundant approval step", async () => {
  const prior = "r-" + "c".repeat(32)
  const requests = setup("/projects/" + id, release, undefined, undefined, prior)
  await findStartButton()
  expect(screen.queryByRole("button", { name: "Rollback", exact: true })).toBeNull()
  await userEvent.setup().click(screen.getByRole("tab", { name: "Deployments" }))
  const rollback = screen.getByRole("button", { name: "Rollback", exact: true }) as HTMLButtonElement
  expect(rollback.disabled).toBe(false)
  expect(screen.queryByRole("checkbox", { name: "Approve local Node execution" })).toBeNull()
  await userEvent.setup().click(rollback)
  await screen.findByRole("button", { name: "Stop", exact: true })
  expect(requests.mock.calls.filter(([url, options]) => String(url).endsWith("/rollback") && options?.method === "POST")).toHaveLength(1)
  expect(requests.mock.calls.every(([url]) => !String(url).endsWith("/rollback-preview"))).toBe(true)
})

it("keeps Verify HTTP in the common summary", async () => {
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const requests = setup("/projects/" + id, release, undefined, () => gate)
  const user = userEvent.setup()
  await findStartButton()
  const initial = screen.getByText("HTTP readiness: Not checked")
  await user.click(screen.getByRole("button", { name: "Verify HTTP" }))
  expect(screen.getByText("HTTP readiness: Checking…")).toBe(initial)
  await act(async () => { finish() })
  const badge = await screen.findByText("HTTP readiness: Not ready")
  expect(badge).toBe(initial)
  expect(badge.getAttribute("data-slot")).toBe("badge")
  expect(screen.getByLabelText("Node runtime summary").contains(badge)).toBe(true)
  expect(screen.queryByRole("heading", { name: "Deployment preparation" })).toBeNull()
  const verify = screen.getByRole("button", { name: "Verify HTTP" })
  expect(screen.getByRole("region", { name: "Node runtime actions" }).contains(verify)).toBe(true)
  expect(screen.getAllByRole("button", { name: "Verify HTTP" })).toHaveLength(1)
  await user.click(screen.getByRole("tab", { name: "Source" }))
  expect(screen.getByRole("button", { name: "Verify HTTP" })).toBe(verify)
  expect(screen.getByText("HTTP readiness: Not ready")).toBe(badge)
  await user.click(screen.getByRole("tab", { name: "Deployments" }))
  expect(screen.getByRole("heading", { name: "HTTP check history" })).toBeTruthy()
  expect(screen.getByLabelText("Manual readiness history")).toBeTruthy()
  await user.click(screen.getByRole("tab", { name: "Overview" }))
  expect(screen.queryByLabelText("Manual readiness history")).toBeNull()
  expect(screen.queryByText("Current Node readiness checked against verified local ownership.")).toBeNull()
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("rejects unknown IDs without inspecting another application", async () => {
  const requests = setup("/projects/node-" + "c".repeat(32))
  await screen.findByRole("alert", { name: "" })
  expect(screen.getByText("Project not found. It may have been archived.")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Check Archives" }).getAttribute("href")).toBe("/archives?project=node-" + "c".repeat(32))
  expect(requests.mock.calls.map(([url]) => String(url))).toEqual([api])
})

it("keeps legacy deep links and starts directly on trusted LAN", async () => {
  const requests = setup("/projects?project=" + id)
  const user = userEvent.setup()
  await screen.findByRole("heading", { name: "Workspace demo" })
  await user.click(await findStartButton())
  await waitFor(() => expect(screen.getByRole("button", { name: "Stop", exact: true })).toBeTruthy())
  expect(screen.queryByRole("dialog", { name: "Start Node application" })).toBeNull()
  const open = screen.getByRole("link", { name: "Open application" })
  expect(open.parentElement?.firstElementChild).toBe(open)
  expect(screen.queryByRole("heading", { name: "Deployment preparation" })).toBeNull()
  expect(open.getAttribute("href")).toBe("http://" + window.location.hostname + ":19300/")
  expect(open.getAttribute("target")).toBe("_blank")
  await user.click(screen.getByRole("tab", { name: "Settings" }))
  const archive = await screen.findByRole("button", { name: "Archive project" }) as HTMLButtonElement
  expect(archive.disabled).toBe(true)
  expect(archive.getAttribute("aria-describedby")).toBe(screen.getByText("Stop the project before archiving.").id)
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("distinguishes a failed Node HTTP check from an unchecked or not-ready application", async () => {
  let checks = 0
  const requests = setup("/projects/" + id, release, undefined, async () => {
    if (++checks === 1) throw new Error("Fixture health endpoint unavailable")
  })
  const user = userEvent.setup()
  await findStartButton()
  const badge = screen.getByText("HTTP readiness: Not checked")
  const verify = screen.getByRole("button", { name: "Verify HTTP" })
  await user.click(verify)
  expect(await screen.findByText("HTTP readiness: Check failed")).toBe(badge)
  expect(screen.queryByText("HTTP readiness: Not checked")).toBeNull()
  expect(screen.queryByText("HTTP readiness: Not ready")).toBeNull()
  await user.click(verify)
  expect(await screen.findByText("HTTP readiness: Not ready")).toBe(badge)
  expect(screen.queryByText("HTTP readiness: Check failed")).toBeNull()
  expect(checks).toBe(2)
  expect(requests.mock.calls.every(([, options]) => (options?.method ?? "GET") === "GET")).toBe(true)
})

it("distinguishes a local address from an HTTP-ready application without another write", async () => {
  const requests = setup("/projects/" + id)
  const original = requests.getMockImplementation()!
  let ready = true
  requests.mockImplementation(async (url, options) => {
    if (!ready && String(url) === api + "/" + id + "/health")
      return { ok: true, json: async () => ({ health: { state: "running", release, ready: false } }) }
    return original(url, options)
  })
  const user = userEvent.setup()
  await user.click(await findStartButton())
  const open = await screen.findByRole("link", { name: "Open application" })
  const address = open.getAttribute("href")
  ready = false
  await user.click(screen.getByRole("button", { name: "Verify HTTP" }))
  const fallback = await screen.findByRole("link", { name: "Open local address" })
  expect(fallback.getAttribute("href")).toBe(address)
  expect(screen.queryByRole("link", { name: "Open application" })).toBeNull()
  ready = true
  await user.click(screen.getByRole("button", { name: "Verify HTTP" }))
  expect((await screen.findByRole("link", { name: "Open application" })).getAttribute("href")).toBe(address)
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("deploys a prepared trusted-LAN candidate without an approval checkbox", async () => {
  const requests = setup("/projects/" + id, "r-" + "c".repeat(32))
  const next = await screen.findByRole("button", { name: "Open Deployments" }, { timeout: 5000 })
  expect(screen.queryByRole("button", { name: "Deploy update" })).toBeNull()
  await userEvent.setup().click(next)
  const publish = await screen.findByRole("button", { name: "Deploy update" }) as HTMLButtonElement
  expect(publish.disabled).toBe(false)
  expect(screen.queryByRole("checkbox", { name: "Approve local Node execution" })).toBeNull()
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
  await userEvent.setup().click(publish)
  await screen.findByRole("button", { name: "Stop", exact: true })
  expect(requests.mock.calls.filter(([url, options]) => String(url).endsWith("/deploy") && options?.method === "POST")).toHaveLength(1)
})

it("opens only the selected project's logs after an unconfirmed deployment", async () => {
  const requests = setup("/projects/" + id + "?tab=deployments", "r-" + "c".repeat(32))
  const original = requests.getMockImplementation()!
  requests.mockImplementation(async (url, options) => {
    if (String(url).endsWith("/deploy") && options?.method === "POST") throw new Error("lost acknowledgement")
    return original(url, options)
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "Deploy update" }, { timeout: 5000 }))
  await screen.findByText(/Node action result unconfirmed/)
  expect(screen.queryAllByRole("button", { name: /Deploy selected release|Deploy update/ }).every(button => (button as HTMLButtonElement).disabled)).toBe(true)
  const verify = screen.getByRole("button", { name: "Verify HTTP" }) as HTMLButtonElement
  expect(verify.disabled).toBe(true)
  await user.click(verify)
  expect(requests.mock.calls.filter(([url]) => String(url).endsWith("/health"))).toHaveLength(0)
  expect(screen.getByRole("button", { name: "Check application" })).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Open Logs" }))
  await screen.findByText("owned node log")
  expect(screen.getByRole("tab", { name: "Logs" }).getAttribute("aria-selected")).toBe("true")
  expect(screen.queryByRole("button", { name: "Open Logs" })).toBeNull()
  const reads = requests.mock.calls.filter(([url]) => String(url).endsWith("/runtime")).length
  const logReads = () => requests.mock.calls.filter(([url]) => String(url).endsWith("/logs")).map(([url]) => url)
  expect(logReads()).toEqual([api + "/" + id + "/logs"])
  await user.click(screen.getByRole("button", { name: "Check application" }))
  await waitFor(() => expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Port: 19300"))
  expect(screen.queryByRole("button", { name: "Check application" })).toBeNull()
  expect((screen.getByRole("button", { name: "Verify HTTP" }) as HTMLButtonElement).disabled).toBe(false)
  expect(requests.mock.calls.filter(([url]) => String(url).endsWith("/runtime"))).toHaveLength(reads + 1)
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([api + "/" + id + "/deploy"])
  await waitFor(() => expect(logReads()).toEqual([api + "/" + id + "/logs", api + "/" + id + "/logs"]))
})

it("does not offer redundant install or build for a verified no-op candidate", async () => {
  const requests = setup("/projects/" + id + "?tab=build")
  const install = await screen.findByRole("button", { name: "Install dependencies", exact: true })
  expect(screen.queryByRole("checkbox", { name: "Approve Node dependency install" })).toBeNull()
  expect(screen.queryByRole("checkbox", { name: "Approve Node build execution" })).toBeNull()
  await screen.findByText("No dependency installation required.")
  await screen.findByText("No build required.")
  expect((install as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button", { name: "Build", exact: true }) as HTMLButtonElement).disabled).toBe(true)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it.each([false, true])("loads only the matching staged source and preserves keyboard context (focus moved=%s)", async (moveFocus) => {
  const requests = setup("/projects/" + id + "?tab=source")
  const original = requests.getMockImplementation()!
  const sourcePath = api + "/" + id + "/source"
  let mode = "offline"
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  requests.mockImplementation(async (url, options) => {
    if (url !== sourcePath) return original(url, options)
    expect(options?.method ?? "GET").toBe("GET")
    if (mode === "offline") throw new Error("unavailable")
    if (mode === "other-release") return { ok: true, json: async () => ({ source: {
      release: "r-" + "c".repeat(32), manifest: "{}", lockfile: "{}", serverSource: "// wrong release",
    } }) }
    await gate
    return original(url, options)
  })
  const load = await screen.findByRole("button", { name: "Load staged source" }) as HTMLButtonElement
  const user = userEvent.setup()
  await waitFor(() => expect(load.disabled).toBe(false))
  const initialReads = requests.mock.calls.filter(([url]) => url === sourcePath).length
  expect(initialReads).toBeGreaterThan(0)
  mode = "other-release"
  load.focus()
  await user.keyboard("{Enter}")
  await screen.findByText("Invalid verified candidate source")
  expect(screen.queryByText("Staged candidate — not necessarily live")).toBeNull()
  await waitFor(() => expect(load.disabled).toBe(false))

  mode = "matching-release"
  load.focus()
  await user.keyboard("{Enter}")
  await waitFor(() => expect(load.disabled).toBe(true))
  const alternate = screen.getByRole("heading", { name: "Source files" })
  if (moveFocus) {
    alternate.tabIndex = -1
    alternate.focus()
  }
  await act(async () => { finish(); await gate })
  await screen.findByText("Staged candidate — not necessarily live")
  expect(screen.queryByRole("button", { name: "Load staged source" })).toBeNull()
  expect(document.activeElement).toBe(moveFocus ? alternate : screen.getByRole("button", { name: "Edit source files" }))
  expect(requests.mock.calls.filter(([url]) => url === sourcePath)).toHaveLength(initialReads + 2)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("explains an owned Node readiness failure and clears it after a successful check", async () => {
  const requests = setup("/projects/" + id)
  const original = requests.getMockImplementation()
  if (!original) throw new Error("Missing Node fixture implementation")
  let ready = true
  const fixtureHealth = api + "/" + id + "/health"
  requests.mockImplementation(async (url, options) => {
    if (String(url) === fixtureHealth)
      return { ok: true, json: async () => ({ health: { state: "running", release, ready } }) }
    return original(url, options)
  })
  const user = userEvent.setup()
  await user.click(await findStartButton())
  await screen.findByRole("button", { name: "Stop", exact: true })
  ready = false
  await user.click(screen.getByRole("button", { name: "Verify HTTP" }))
  const diagnostic = await screen.findByText(/Node is running, but the readiness check did not pass/)
  expect(diagnostic.textContent).toContain("device port 19300")
  expect(diagnostic.textContent).toContain("Open Logs")
  ready = true
  await user.click(screen.getByRole("button", { name: "Verify HTTP" }))
  await screen.findByText(/^HTTP readiness:\s*Ready$/)
  expect(screen.queryByText(/Node is running, but the readiness check did not pass/)).toBeNull()
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})
