import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, screen, waitFor } from "@testing-library/react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"
vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))
import ProjectsPage from "@/app/projects/page"

const api = "/api/v1/node-projects"
const id = "node-" + "a".repeat(32)
const release = "r-" + "b".repeat(32)
const project = {
  id, name: "Workspace demo", kind: "node", state: "source-staged",
  runtime: "not-provisioned", activeRelease: null, candidateRelease: release,
  previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-25T12:00:00Z",
}
afterEach(() => vi.unstubAllGlobals())

const findStartButton = () => screen.findByRole("button", { name: "Start", exact: true })

function setup(path = "/projects", candidateRelease = release, beforeRuntime?: () => Promise<void>, beforeHealth?: () => Promise<void>, previousGoodRelease: string | null = null, publicEnabled = false, beforeSource?: () => Promise<void>) {
  let running = false
  let activeRelease = release
  let published = false
  let captured = false
  const backupSnapshot = "d".repeat(64)
  const publication = () => ({ siteId: id, state: published ? "url-assigned" : "stopped",
    url: published ? "https://node-fixture.trycloudflare.com" : null,
    reason: published ? "public-https-verified" : null })
  const runtime = () => ({
    state: running ? "running" : "stopped", desired: running ? "running" : "stopped",
    port: 19300, lanPort: running ? 19300 : null, activeRelease, lastGoodRelease: activeRelease,
    previousGoodRelease, history: [],
  })
  const requests = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const endpoint = String(url)
    const ok = (value: unknown) => ({ ok: true, json: async () => value })
    if (endpoint === api) return ok({ accessMode: "trusted-lan", projects: [{ ...project, candidateRelease }] })
    if (endpoint === api + "/" + id + "/runtime") {
      await beforeRuntime?.()
      return ok({ runtime: runtime(), executionEnabled: true })
    }
    if (endpoint === api + "/toolchain") return ok({ toolchain: { nodeVersion: "v26.13.0", npmVersion: "11.6.2" } })
    if (endpoint === api + "/registry") return ok({ registries: { modules: [{}], services: [], projects: [] } })
    if (endpoint === api + "/" + id + "/plan") return ok({
      executionEnabled: true, plan: { release: candidateRelease, allowed: true, missingTools: [], conflicts: [], reason: "ready" },
    })
    if (endpoint === api + "/" + id + "/releases") return ok({ releases: [] })
    if (endpoint === api + "/" + id + "/project-backups") {
      if (options?.method === "POST") {
        expect(running).toBe(false)
        expect(JSON.parse(String(options.body))).toEqual({ approved: true, archived: false })
        captured = true
        return ok({ projectId: id, snapshot: backupSnapshot, scope: "full-project", bytes: 42 })
      }
      return ok({ enabled: true, snapshots: captured ? [{ projectId: id, snapshot: backupSnapshot,
        time: "2026-12-16T00:00:00Z", scope: "full-project", logicalBytes: 42 }] : [] })
    }
    if (endpoint === api + "/" + id + "/source") {
      await beforeSource?.()
      return ok({ source: { release: candidateRelease, manifest: '{"name":"staged-app"}',
        lockfile: '{"lockfileVersion":3}', serverSource: "// verified staged source",
        extraFiles: {}, assetFiles: {} } })
    }
    if (endpoint === api + "/" + id + "/publication") return ok({
      publication: publication(), enabled: publicEnabled,
    })
    if (endpoint === api + "/" + id + "/publish-public" && options?.method === "POST") {
      expect(publicEnabled && running).toBe(true)
      expect(JSON.parse(String(options.body))).toEqual({ approved: true })
      published = true
      return ok({ publication: publication(), enabled: publicEnabled })
    }
    if (endpoint === api + "/" + id + "/unpublish-public" && options?.method === "POST") {
      expect(JSON.parse(String(options.body))).toEqual({ approved: true })
      published = false
      return ok({ publication: publication(), enabled: publicEnabled })
    }
    if (endpoint === api + "/" + id + "/logs") return ok({ logs: { lines: ["owned node log"] } })
    if (endpoint === api + "/" + id + "/traffic?range=24h") return ok({ projectId: id, state: "missing" })
    if (endpoint === api + "/" + id + "/check-build" && options?.method === "POST")
      return ok({ buildCheck: { release, status: "syntax-valid", executed: false } })
    if (endpoint === api + "/" + id + "/health") {
      await beforeHealth?.()
      return ok({ health: { state: runtime().state, release: activeRelease, ready: running } })
    }
    if (endpoint === api + "/" + id + "/start" && options?.method === "POST") {
      expect(JSON.parse(String(options.body))).toEqual({ approved: true })
      running = true
      return ok({ runtime: runtime() })
    }
    if (endpoint === api + "/" + id + "/deploy" && options?.method === "POST") {
      expect(JSON.parse(String(options.body))).toEqual({ approved: true, release: candidateRelease })
      activeRelease = candidateRelease
      running = true
      return ok({ runtime: runtime() })
    }
    if (endpoint === api + "/" + id + "/rollback" && options?.method === "POST" && previousGoodRelease) {
      expect(JSON.parse(String(options.body))).toEqual({ approved: true })
      activeRelease = previousGoodRelease
      running = true
      return ok({ runtime: runtime() })
    }
    if (endpoint === api + "/" + id + "/dependency-review") return ok({
      dependencyInstallEnabled: true, review: { release: candidateRelease, status: "not-required",
        dependencyCount: 0, installRequired: false, buildRequired: false, blockers: [],
        installCommand: null, buildCommand: null, executed: false },
    })
    if (endpoint === api + "/" + id + "/build-review") return ok({
      buildEnabled: true, review: { release: candidateRelease, status: "not-required",
        dependencyCount: 0, buildRequired: false, dependenciesPrepared: true,
        artifactVerified: false, script: null, blockers: [] },
    })
    throw new Error("Unexpected endpoint " + endpoint)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/projects" element={<ProjectsPage />}>
      <Route index element={<></>} />
      <Route path="new" element={<></>} />
      <Route path="backups" element={<></>} />
      <Route path="diagnostics" element={<></>} />
      <Route path=":id" element={<></>} />
    </Route>
  </Routes></MemoryRouter>)
  return requests
}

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
  expect(buttons).toHaveLength(5)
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

it("ends initial loading on a failed runtime read without presenting a known port or execution permission", async () => {
  const requests = setup("/projects/" + id, release, async () => { throw new Error("offline") })
  await screen.findByText("Owning Node project unavailable. Refresh before any action.")
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Unverified")
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Port: Unknown")
  expect(screen.queryByText("Loading application…")).toBeNull()
  expect(screen.queryByText("Execution unavailable; review runtime permissions.")).toBeNull()
  expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull()
  expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false)
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("separates the catalog, create screen and application workspace tabs", async () => {
  setup()
  const user = userEvent.setup()
  await screen.findByRole("button", { name: "Workspace demo" })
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
  expect(screen.queryByRole("button", { name: "Workspace demo" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Applications" }))
  await user.click(await screen.findByRole("button", { name: "Workspace demo" }))
  await screen.findByRole("heading", { name: "Workspace demo" })
  await findStartButton()
  expect(screen.queryByRole("button", { name: "Applications" })).toBeNull()
  const summary = screen.getByLabelText("Node runtime summary")
  const actions = screen.getByRole("region", { name: "Node runtime actions" })
  const summaryRow = summary.closest("[data-node-summary-row]")
  expect(summaryRow?.classList.contains("space-y-4")).toBe(true)
  expect(summary.nextElementSibling).toBe(actions)
  expect(actions.contains(screen.getByRole("button", { name: "Start", exact: true }))).toBe(true)
  const rollback = screen.getByRole("button", { name: "Rollback", exact: true }) as HTMLButtonElement
  expect(actions.contains(rollback)).toBe(true)
  expect(rollback.disabled).toBe(true)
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

it("rolls back directly on trusted LAN without a redundant approval step", async () => {
  const prior = "r-" + "c".repeat(32)
  const requests = setup("/projects/" + id, release, undefined, undefined, prior)
  await findStartButton()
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
  const initial = screen.getByText("HTTP: not checked")
  await user.click(screen.getByRole("button", { name: "Verify HTTP" }))
  expect(screen.getByText("HTTP: checking")).toBe(initial)
  await act(async () => { finish() })
  const badge = await screen.findByText("HTTP: not ready")
  expect(badge).toBe(initial)
  expect(badge.getAttribute("data-slot")).toBe("badge")
  expect(screen.getByLabelText("Node runtime summary").contains(badge)).toBe(true)
  expect(screen.queryByRole("heading", { name: "Deployment preparation" })).toBeNull()
  const verify = screen.getByRole("button", { name: "Verify HTTP" })
  expect(screen.getByRole("region", { name: "Node runtime actions" }).contains(verify)).toBe(true)
  expect(screen.getAllByRole("button", { name: "Verify HTTP" })).toHaveLength(1)
  await user.click(screen.getByRole("tab", { name: "Source" }))
  expect(screen.getByRole("button", { name: "Verify HTTP" })).toBe(verify)
  expect(screen.getByText("HTTP: not ready")).toBe(badge)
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
  expect(screen.getByText("Application not found.")).toBeTruthy()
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
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("deploys a prepared trusted-LAN candidate without an approval checkbox", async () => {
  const requests = setup("/projects/" + id, "r-" + "c".repeat(32))
  const publish = await screen.findByRole("button", { name: "Publish update" }) as HTMLButtonElement
  expect(publish.disabled).toBe(false)
  expect(screen.queryByRole("checkbox", { name: "Approve local Node execution" })).toBeNull()
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
  await userEvent.setup().click(publish)
  await screen.findByRole("button", { name: "Stop", exact: true })
  expect(requests.mock.calls.filter(([url, options]) => String(url).endsWith("/deploy") && options?.method === "POST")).toHaveLength(1)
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

it("loads only active Node observation tabs and uses one master refresh", async () => {
  const requests = setup("/projects/" + id)
  const user = userEvent.setup()
  await findStartButton()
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

it("keeps the catalog free of diagnostic reads on entry and refresh", async () => {
  const requests = setup()
  const user = userEvent.setup()
  await screen.findByRole("button", { name: "Workspace demo" })
  expect(screen.queryByLabelText("Node hosting status")).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(requests.mock.calls.filter(([url]) => String(url) === api)).toHaveLength(2))
  expect(requests.mock.calls.every(([url, options]) => String(url) === api && options?.method !== "POST")).toBe(true)
})

it("retains preparation while locking actions during refresh", async () => {
  const delay: { gate?: Promise<void> } = {}
  let finish!: () => void
  const requests = setup("/projects/" + id, "r-" + "c".repeat(32), async () => { await delay.gate })
  const start = await findStartButton() as HTMLButtonElement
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
  expect((screen.getByRole("button", { name: "Publish update" }) as HTMLButtonElement).disabled).toBe(true)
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
