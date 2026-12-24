import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { render as renderBase, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))
import ProjectsPage from "./helpers/node-project-workflow-harness"
const ID = "node-" + "a".repeat(32)
const RELEASE = "r-" + "b".repeat(32)
const OWNER_TOKEN = "A".repeat(40)
afterEach(() => { vi.unstubAllGlobals(); observers.splice(0).forEach(x => x.disconnect()) })

const observers: MutationObserver[] = []
function render(ui: React.ReactElement) {
  const view = renderBase(ui)
  const expand = () => view.container.querySelectorAll<HTMLDetailsElement>(
    'details[data-testid^="node-"]',
  ).forEach(section => { section.open = true })
  const watcher = new MutationObserver(expand)
  watcher.observe(view.container, { childList: true, subtree: true })
  observers.push(watcher)
  expand()
  return view
}

// The owner session is a separate, private contract from each tested endpoint.
// Do not weaken production authorization just to satisfy old source-flow mocks.
async function unlockNodeOwner(pasteFixtureToken = false) {
  const fetchOriginal = globalThis.fetch
  vi.stubGlobal("fetch", (url: RequestInfo | URL, options?: RequestInit) => {
    if (String(url) === "/api/v1/termux-admin?mode=hosting-security") {
      expect((options?.headers as Record<string, string>)["X-PocketHost-Node-Owner"])
        .toBe(OWNER_TOKEN)
      return Promise.resolve({ ok: true, json: async () => ({
        configured: true, authorized: true, mode: "protected", selectedMode: "protected", policyValid: true, nodeEnabled: true, pythonEnabled: true, localControl: false, restartRequired: false,
      }) })
    }
    return fetchOriginal(url, options)
  })
  const user = userEvent.setup()
  const input = await screen.findByLabelText("Owner token")
  if (pasteFixtureToken) {
    await user.click(input)
    await user.paste(OWNER_TOKEN)
  } else await user.type(input, OWNER_TOKEN)
  await user.click(screen.getByRole("button", { name: "Unlock management" }))
  await screen.findByText("Owner access unlocked.")
}

it("keeps a disabled Node API distinct from an empty project list", async () => {
  const requests = vi.fn(async () => ({ ok: false, status: 404 }))
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await screen.findByText("Node Hosting is not enabled on this panel.")
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  expect(screen.queryByRole("alert")).toBeNull()
  expect(screen.queryByText("No Node projects yet.")).toBeNull()
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button", { name: "Inspect hosting registries" }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button", { name: "Inspect Node backups" }) as HTMLButtonElement).disabled).toBe(true)
  expect(requests.mock.calls).toHaveLength(1)
})

it.each([
  [403, "Owner authentication required or Node access denied."],
  [503, "Could not load Node projects. Try Refresh."],
])("displays API error %i without claiming that Node projects are empty", async (status, message) => {
  const requests = vi.fn(async () => ({ ok: false, status }))
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  expect((await screen.findByRole("alert")).textContent).toBe(message)
  expect(screen.queryByText("No Node projects yet.")).toBeNull()
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true)
  expect(requests.mock.calls).toHaveLength(1)
})

it("rejects invalid Node project inventory without hiding an error as an empty catalog", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true, status: 200, json: async () => ({ projects: [{ id: "foreign" }] }),
  })))
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await screen.findByText("Invalid Node project registry response")
  expect(screen.queryByText("No Node projects yet.")).toBeNull()
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true)
})
it("keeps Node project creation locked when the owner token is rejected", async () => {
  const fetchMock = vi.fn(async (url: RequestInfo | URL, _options?: RequestInit) => {
    void _options
    if (String(url) === "/api/v1/node-projects")
      return { ok: true, json: async () => ({ projects: [] }) }
    if (String(url) === "/api/v1/termux-admin?mode=hosting-security")
      return { ok: true, json: async () => ({ configured: true, authorized: false, mode: "protected", selectedMode: "protected", policyValid: true, nodeEnabled: true, pythonEnabled: true, localControl: false, restartRequired: false, }) }
    throw new Error("Unexpected owner operation")
  })
  vi.stubGlobal("fetch", fetchMock)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await screen.findByText("No Node projects yet.")
  const user = userEvent.setup()
  await user.type(screen.getByLabelText("Project name"), "Trusted project")
  const create = screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement
  expect(create.disabled).toBe(true)
  await user.type(screen.getByLabelText("Owner token"), "B".repeat(40))
  await user.click(screen.getByRole("button", { name: "Unlock management" }))
  await screen.findByText("Invalid owner token.")
  expect(create.disabled).toBe(true)
  expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0)
})

it("locking owner access drops authenticated management privileges without resetting the catalog", async () => {
  const requests = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url) === "/api/v1/node-projects")
      return { ok: true, status: 200, json: async () => ({ projects: [] }) }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await screen.findByText("No Node projects yet.")
  await unlockNodeOwner()
  const user = userEvent.setup()
  await user.type(screen.getByLabelText("Project name"), "Test project")
  const create = screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement
  expect(create.disabled).toBe(false)
  await user.click(screen.getByRole("button", { name: "Lock" }))
  expect((screen.getByLabelText("Owner token") as HTMLInputElement).value).toBe("")
  expect(create.disabled).toBe(true)
  expect(screen.getByText("Owner access locked.")).toBeTruthy()
  expect(screen.getByText("No Node projects yet.")).toBeTruthy()
})

function createM3Fixture(initialStaged = false) {
  let projects: unknown[] = []
  let releases: unknown[] = []
  const calls = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const path = String(url)
    if (path === "/api/v1/node-projects" && !options?.method)
      return { ok: true, json: async () => ({ projects }) }
    if (path === "/api/v1/node-projects/" && options?.method === "POST") {
      expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-node-project")
      const project = { id: ID, name: "My node", kind: "node", state: "created",
        runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
        previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-09T12:00:00Z" }
      projects = [project]
      return { ok: true, json: async () => ({ project }) }
    }
    if (path === "/api/v1/node-projects/" + ID + "/stage" && options?.method === "POST") {
      const envelope = JSON.parse(String(options.body))
      expect(envelope.expectedCandidate).toBeNull()
      expect(envelope.expectedRevision).toBe(0)
      expect(envelope.packageJson.scripts.start).toBe("node server.mjs")
      expect(envelope.packageJson.name).toBe("imported-node")
      expect(envelope.serverSource).toBe("console.log('uploaded Node')")
      const project = { ...(projects[0] as Record<string, unknown>), state: "source-staged",
        candidateRelease: RELEASE, deploymentCount: 1 }
      projects = [project]
      releases = [{ id: RELEASE, active: false, candidate: true, previousCandidate: false,
        sourceIntegrity: "verified",
        dependencyPlan: { packageName: "my-node-site", packageVersion: "1.0.0", dependencyCount: 0, status: "review-required" } }]
      return { ok: true, json: async () => ({ project }) }
    }
    if (path === "/api/v1/node-projects/toolchain" && !options?.method)
      return { ok: true, json: async () => ({ toolchain: {
        nodeVersion: "v26.13.0", npmVersion: "11.6.2",
      } }) }
    if (path === "/api/v1/node-projects/backup" && !options?.method)
      return { ok: true, json: async () => ({ backup: {
        initialized: false, repositoryPresent: false, keyPresent: false,
      }, backupsEnabled: false }) }
    if (path === "/api/v1/node-projects/registry" && !options?.method)
      return { ok: true, json: async () => ({ registries: {
        schemaVersion: 1,
        modules: [{ id: "nodejs" }],
        services: [],
        projects: [{ id: ID }],
      } }) }
    if (path === "/api/v1/node-projects/" + ID + "/source" && !options?.method)
      return { ok: true, json: async () => ({ source: {
        release: RELEASE,
        manifest: JSON.stringify({ name: "restored-node", version: "2.0.0", scripts: { start: "node server.mjs" } }),
        lockfile: JSON.stringify({ name: "restored-node", version: "2.0.0", lockfileVersion: 3,
          packages: { "": { name: "restored-node", version: "2.0.0" } } }),
        serverSource: "console.log('verified release')",
      } }) }
    if (path === "/api/v1/node-projects/" + ID + "/health" && !options?.method)
      return { ok: true, json: async () => ({ health: {
        state: "not-provisioned", release: null, ready: null,
      } }) }
    if (path === "/api/v1/node-projects/" + ID + "/check-build" && options?.method === "POST")
      return { ok: true, json: async () => ({ buildCheck: {
        release: RELEASE, status: "syntax-valid", executed: false,
      } }) }
    if (path === "/api/v1/node-projects/" + ID + "/runtime" && !options?.method)
      return { ok: true, json: async () => ({ runtime: {
        state: "not-provisioned", port: null, desired: "stopped", activeRelease: null,
        lastGoodRelease: null, previousGoodRelease: null, history: [] }, executionEnabled: false }) }
    if (path === "/api/v1/node-projects/" + ID + "/plan" && !options?.method)
      return { ok: true, json: async () => ({ plan: {
        release: RELEASE, port: null, missingTools: [], conflicts: [],
        dependencyCount: 0, allowed: true, reason: "ready-for-explicit-local-deploy"
      }, executionEnabled: false }) }
    if (path === "/api/v1/node-projects/" + ID + "/releases" && !options?.method)
      return { ok: true, json: async () => ({ releases }) }
    return { ok: false, status: 404 }
  })
  if (initialStaged) {
    projects = [{ id: ID, name: "My node", kind: "node", state: "created",
        runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
        previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-09T12:00:00Z" }]
    projects = [{ ...(projects[0] as Record<string, unknown>), state: "source-staged",
        candidateRelease: RELEASE, deploymentCount: 1 }]
    releases = [{ id: RELEASE, active: false, candidate: true, previousCandidate: false,
        sourceIntegrity: "verified",
        dependencyPlan: { packageName: "my-node-site", packageVersion: "1.0.0", dependencyCount: 0, status: "review-required" } }]
  }
  return calls
}

it("M3a browser creates and stages a real API-backed Node source candidate without running it", async () => {
  const user = userEvent.setup()
  const calls = createM3Fixture()
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner(true)
  await screen.findByText("No Node projects yet.")
  await user.click(screen.getByRole("button", { name: "Check Node tools" }))
  await screen.findByText("Installed tools: Node v26.13.0 · npm 11.6.2")
  await user.type(screen.getByLabelText("Project name"), "My node")
  await user.click(screen.getByRole("button", { name: "Create project" }))
  await screen.findByText("Private Node project created.")
  const previousManifest = (screen.getByLabelText("package.json") as HTMLTextAreaElement).value
  await user.upload(screen.getByLabelText("Load local Node files"), [
    new File(["{}"], "package.json"),
    new File(["{}"], "package-lock.json"),
  ])
  await screen.findByText("Select exactly package.json, package-lock.json and server.mjs.")
  expect((screen.getByLabelText("package.json") as HTMLTextAreaElement).value).toBe(previousManifest)
  expect(calls.mock.calls.filter(call => String(call[0]).endsWith("/stage"))).toHaveLength(0)
  const importedPackage = {
    name: "imported-node", version: "1.2.3", scripts: { start: "node server.mjs" },
  }
  const importedLock = {
    name: "imported-node", version: "1.2.3", lockfileVersion: 3,
    packages: { "": { name: "imported-node", version: "1.2.3" } },
  }
  await user.upload(screen.getByLabelText("Load local Node files"), [
    new File([JSON.stringify(importedPackage)], "package.json"),
    new File([JSON.stringify(importedLock)], "package-lock.json"),
    new File(["console.log('uploaded Node')"], "server.mjs"),
  ])
  await screen.findByText("Three Node files loaded into the editor. Validate and stage to save a candidate.")
  expect((screen.getByLabelText("package.json") as HTMLTextAreaElement).value).toContain("imported-node")
  expect((screen.getByLabelText("server.mjs") as HTMLTextAreaElement).value).toBe("console.log('uploaded Node')")
  expect(calls.mock.calls.filter(call => String(call[0]).endsWith("/stage"))).toHaveLength(0)
  await user.click(screen.getByRole("button", { name: "Validate and stage source" }))
  await screen.findByText("Source candidate staged. Review the execution plan before deploying.")
  expect(calls.mock.calls.filter(call => String(call[0]).endsWith("/stage"))).toHaveLength(1)
  expect(calls.mock.calls.some(call => String(call[0]).includes("/start"))).toBe(false)
  expect(calls.mock.calls.some(call => String(call[0]).endsWith("/deploy"))).toBe(false)
})

it("M3b browser reopens the verified staged Node candidate and inspects it without running it", async () => {
  const user = userEvent.setup()
  const calls = createM3Fixture(true)
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner(true)
  await user.click(await screen.findByRole("button", { name: "My node" }))
  await user.click(await screen.findByRole("button", { name: "Load staged source" }))
  await screen.findByText("Verified staged source loaded into editor; no process changed.")
  expect((screen.getByLabelText("package.json") as HTMLTextAreaElement).value).toContain('restored-node')
  expect((screen.getByLabelText("server.mjs") as HTMLTextAreaElement).value).toContain('verified release')
  expect(screen.getByText(/Process: Not deployed · Live:/)).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Inspect hosting registries" }))
  await screen.findByText(/Modules: 1 · Services: 0 · Projects: 1/)
  await user.click(screen.getByRole("button", { name: "Inspect Node backups" }))
  await screen.findByText(/Restic: not ready\. Mutations: disabled\./)
  expect(screen.getByRole("button", { name: "Create Node backup" }).hasAttribute("disabled")).toBe(true)
  expect(screen.queryByRole("table", { name: "Node snapshots" })).toBeNull()

  expect(screen.getByRole("button", { name: "Deploy selected release" }).hasAttribute("disabled")).toBe(true)
  await user.click(screen.getByRole("button", { name: "Check live readiness" }))
  await screen.findByText(/HTTP readiness: not probed/)
  await user.click(screen.getByRole("button", { name: "Check Node build syntax" }))
  await screen.findByText(/Candidate syntax: syntax-valid/)
  expect(screen.getByRole("button", { name: "Rollback active release" }).hasAttribute("disabled")).toBe(true)
  expect(screen.getByRole("button", { name: "Preview local response" }).hasAttribute("disabled")).toBe(true)
  expect(calls.mock.calls.some(call => String(call[0]).includes("/start"))).toBe(false)
  expect(calls.mock.calls.filter(call => String(call[0]).endsWith("/stage"))).toHaveLength(0)
  expect(calls.mock.calls.some(call => String(call[0]).endsWith("/deploy"))).toBe(false)
})

it("treats a malformed installed-tool report as an error without claiming versions", async () => {
  const requests = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url) === "/api/v1/node-projects")
      return { ok: true, status: 200, json: async () => ({ projects: [] }) }
    if (String(url) === "/api/v1/node-projects/toolchain")
      return { ok: true, status: 200, json: async () => ({
        toolchain: { nodeVersion: "not a version", npmVersion: null },
      }) }
    throw new Error("Unexpected endpoint " + String(url))
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await screen.findByText("No Node projects yet.")
  const user = userEvent.setup()
  await user.click(screen.getByRole("button", { name: "Check Node tools" }))
  await screen.findByText("Invalid Node toolchain report")
  expect(screen.queryByText(/Installed tools:/)).toBeNull()
  expect(requests.mock.calls.every(([url]) => String(url).startsWith("/api/v1/node-projects"))).toBe(true)
})

it("starts and restarts only an explicitly approved, verified Node release", async () => {
  const user = userEvent.setup()
  let running = false
  const project = {
    id: ID, name: "Resume Node", kind: "node", state: "source-staged",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: RELEASE,
    previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-09T12:00:00Z",
  }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects" && !options?.method)
      return { ok: true, json: async () => ({ projects: [project] }) }
    if (url === "/api/v1/node-projects/" + ID + "/releases" && !options?.method)
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url === "/api/v1/node-projects/" + ID + "/runtime" && !options?.method)
      return { ok: true, json: async () => ({
        runtime: {
          state: running ? "running" : "stopped", port: 19301,
          desired: running ? "running" : "stopped",
          activeRelease: RELEASE, lastGoodRelease: RELEASE,
          previousGoodRelease: null, history: [],
        },
        executionEnabled: true,
      }) }
    if (url === "/api/v1/node-projects/" + ID + "/plan" && !options?.method)
      return { ok: true, json: async () => ({
        plan: {
          release: RELEASE, port: 19301, missingTools: [], conflicts: [],
          dependencyCount: 0, allowed: true, reason: "ready-for-explicit-local-deploy",
        },
        executionEnabled: true,
      }) }
    if (url === "/api/v1/node-projects/" + ID + "/health")
      return { ok: true, json: async () => ({ health: {
        state: "running", release: RELEASE, ready: true,
      } }) }
    if ((url === "/api/v1/node-projects/" + ID + "/start" ||
         url === "/api/v1/node-projects/" + ID + "/restart") && options?.method === "POST") {
      expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-node-project")
      expect(JSON.parse(String(options.body))).toEqual({ approved: true })
      running = true
      return { ok: true, json: async () => ({ runtime: { state: "running", activeRelease: RELEASE } }) }
    }
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await screen.findByRole("button", { name: "Resume Node" })
  await user.click(screen.getByRole("button", { name: "Resume Node" }))
  await screen.findByText(/Process: Stopped · Live:/)
  const start = screen.getByRole("button", { name: "Start stopped service" }) as HTMLButtonElement
  expect(start.disabled).toBe(true)
  await user.click(screen.getByLabelText("Approve local Node execution"))
  expect(start.disabled).toBe(false)
  await user.click(start)
  await screen.findByText("Previously verified Node release started and readiness confirmed.")
  expect((screen.getByRole("button", { name: "Start stopped service" }) as HTMLButtonElement).disabled).toBe(true)
  const restart = screen.getByRole("button", { name: "Restart service" }) as HTMLButtonElement
  expect(restart.disabled).toBe(true)
  await user.click(screen.getByLabelText("Approve local Node execution"))
  expect(restart.disabled).toBe(false)
  await user.click(restart)
  await screen.findByText("Owned Node service restarted and readiness verified.")
  expect(restart.disabled).toBe(true)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/start"))).toHaveLength(1)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/restart"))).toHaveLength(1)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/deploy"))).toHaveLength(0)
})

it.each(["refresh-failed", "mutation-unconfirmed", "publication-refused"] as const)(
  "disables repeat Node actions when %s",
  async (scenario) => {
    const user = userEvent.setup()
    let submitted = false
    const project = {
      id: ID, name: "Safe Node", kind: "node", state: "source-staged",
      runtime: "not-provisioned", activeRelease: null, candidateRelease: RELEASE,
      previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-09T12:00:00Z",
    }
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/node-projects")
        return { ok: true, json: async () => ({ projects: [project] }) }
      if (url === "/api/v1/node-projects/" + ID + "/releases")
        return { ok: true, json: async () => ({ releases: [] }) }
      if (url.endsWith("/runtime") && !options?.method) {
        if (submitted && scenario === "refresh-failed") return { ok: false, status: 503 }
        return { ok: true, json: async () => ({
          runtime: {
            state: "running", port: 19301, desired: "running",
            activeRelease: RELEASE, lastGoodRelease: RELEASE,
            previousGoodRelease: null, history: [],
          }, executionEnabled: true,
        }) }
      }
      if (url.endsWith("/plan") && !options?.method)
        return { ok: true, json: async () => ({
          plan: { release: RELEASE, port: 19301, missingTools: [],
            conflicts: [], dependencyCount: 0, allowed: true,
            reason: "ready-for-explicit-local-deploy" },
          executionEnabled: true,
        }) }
      if (url.endsWith("/restart") && options?.method === "POST") {
        submitted = true
        if (scenario === "mutation-unconfirmed") throw new Error("connection lost")
        if (scenario === "publication-refused") return { ok: false, status: 409,
          json: async () => ({ error: "node-publication-blocks-runtime" }) }
        return { ok: true, json: async () => ({ runtime: { state: "running", activeRelease: RELEASE } }) }
      }
      throw new Error("Unexpected request " + url)
    })
    vi.stubGlobal("fetch", calls)
    render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
    await screen.findByRole("button", { name: "Safe Node" })
    await user.click(screen.getByRole("button", { name: "Safe Node" }))
    await screen.findByText(/Process: Running · Live:/)
    await user.click(screen.getByLabelText("Approve local Node execution"))
    await user.click(screen.getByRole("button", { name: "Restart service" }))
    await screen.findByText(scenario === "refresh-failed"
      ? "Node action acknowledged, but runtime refresh failed. Review plan before retrying."
      : scenario === "publication-refused"
        ? "Runtime change was blocked until public access is confirmed off. Check Public access before trying again."
        : "Node action result unconfirmed. Refresh runtime status before retrying.")
    expect((screen.getByRole("button", { name: "Restart service" }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: "Stop owned service" }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText("Approve local Node execution") as HTMLInputElement).checked).toBe(false)
    expect(screen.queryByText("Owned Node service restarted and readiness verified.")).toBeNull()
    expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/restart"))).toHaveLength(1)
  },
)

it.each(["response-mismatch", "refresh-mismatch"] as const)(
  "blocks repeat Node action when %s",
  async (scenario) => {
    const user = userEvent.setup()
    let submitted = false
    const project = {
      id: ID, name: "Verified Node", kind: "node", state: "source-staged",
      runtime: "not-provisioned", activeRelease: null, candidateRelease: RELEASE,
      previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-09T12:00:00Z",
    }
    const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input)
      if (url === "/api/v1/node-projects")
        return { ok: true, json: async () => ({ projects: [project] }) }
      if (url.endsWith("/releases")) return { ok: true, json: async () => ({ releases: [] }) }
      if (url.endsWith("/runtime")) return { ok: true, json: async () => ({
        runtime: {
          state: submitted && scenario === "refresh-mismatch" ? "stopped" : "running",
          port: 19301, desired: "running", activeRelease: RELEASE,
          lastGoodRelease: RELEASE, previousGoodRelease: null, history: [],
        }, executionEnabled: true,
      }) }
      if (url.endsWith("/plan")) return { ok: true, json: async () => ({
        plan: { release: RELEASE, port: 19301, missingTools: [], conflicts: [],
          dependencyCount: 0, allowed: true, reason: "ready-for-explicit-local-deploy" },
        executionEnabled: true,
      }) }
      if (url.endsWith("/restart") && options?.method === "POST") {
        submitted = true
        return { ok: true, json: async () => ({
          runtime: { state: scenario === "response-mismatch" ? "stopped" : "running",
            activeRelease: RELEASE },
        }) }
      }
      throw new Error("Unexpected request " + url)
    })
    vi.stubGlobal("fetch", calls)
    render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
    await screen.findByRole("button", { name: "Verified Node" })
    await user.click(screen.getByRole("button", { name: "Verified Node" }))
    await screen.findByText(/Process: Running · Live:/)
    await user.click(screen.getByLabelText("Approve local Node execution"))
    await user.click(screen.getByRole("button", { name: "Restart service" }))
    await screen.findByText(scenario === "response-mismatch"
      ? "Node action response unverified. Refresh runtime status before retrying."
      : "Node action acknowledged, but runtime state differs. Review plan before retrying.")
    expect((screen.getByRole("button", { name: "Restart service" }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText("Owned Node service restarted and readiness verified.")).toBeNull()
    expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/restart"))).toHaveLength(1)
  },
)

it("blocks follow-up Node execution if the owned HTTP readiness proof fails", async () => {
  const user = userEvent.setup()
  const project = {
    id: ID, name: "Unready Node", kind: "node", state: "source-staged",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: RELEASE,
    previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-09T12:00:00Z",
  }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects")
      return { ok: true, json: async () => ({ projects: [project] }) }
    if (url.endsWith("/releases"))
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime"))
      return { ok: true, json: async () => ({ runtime: {
        state: "running", desired: "running", port: 19301,
        activeRelease: RELEASE, lastGoodRelease: RELEASE,
        previousGoodRelease: null, history: [],
      }, executionEnabled: true }) }
    if (url.endsWith("/plan"))
      return { ok: true, json: async () => ({ plan: {
        release: RELEASE, port: 19301, missingTools: [], conflicts: [],
        dependencyCount: 0, allowed: true, reason: "ready-for-explicit-local-deploy",
      }, executionEnabled: true }) }
    if (url.endsWith("/restart") && options?.method === "POST")
      return { ok: true, json: async () => ({ runtime: {
        state: "running", activeRelease: RELEASE,
      } }) }
    if (url.endsWith("/health"))
      return { ok: true, json: async () => ({ health: {
        state: "running", release: RELEASE, ready: false,
      } }) }
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await screen.findByRole("button", { name: "Unready Node" })
  await user.click(screen.getByRole("button", { name: "Unready Node" }))
  await screen.findByText(/Process: Running · Live:/)
  await user.click(screen.getByLabelText("Approve local Node execution"))
  await user.click(screen.getByRole("button", { name: "Restart service" }))
  await screen.findByText(
    "Node process acknowledged, but HTTP readiness was not verified. Review plan before retrying.",
  )
  expect((screen.getByRole("button", { name: "Restart service" }) as HTMLButtonElement).disabled)
    .toBe(true)
  expect((screen.getByRole("button", { name: "Stop owned service" }) as HTMLButtonElement).disabled)
    .toBe(true)
  expect(screen.queryByText("Owned Node service restarted and readiness verified.")).toBeNull()
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/health"))).toHaveLength(1)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/restart"))).toHaveLength(1)
})

it.each(["publication", "refused", "lost"] as const)("keeps Node Start recovery explicit without replay (%s)", async scenario => {
  const user = userEvent.setup()
  let running = false
  const project = {
    id: ID, name: "Resume Node", kind: "node", state: "source-staged",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: RELEASE,
    previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-09T12:00:00Z",
  }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects" && !options?.method)
      return { ok: true, json: async () => ({ projects: [project] }) }
    if (url === "/api/v1/node-projects/" + ID + "/releases" && !options?.method)
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url === "/api/v1/node-projects/" + ID + "/runtime" && !options?.method)
      return { ok: true, json: async () => ({
        runtime: {
          state: running ? "running" : "stopped", port: 19301,
          desired: running ? "running" : "stopped",
          activeRelease: RELEASE, lastGoodRelease: RELEASE,
          previousGoodRelease: null, history: [],
        },
        executionEnabled: true,
      }) }
    if (url === "/api/v1/node-projects/" + ID + "/plan" && !options?.method)
      return { ok: true, json: async () => ({
        plan: {
          release: RELEASE, port: 19301, missingTools: [], conflicts: [],
          dependencyCount: 0, allowed: true, reason: "ready-for-explicit-local-deploy",
        },
        executionEnabled: true,
      }) }
    if (url === "/api/v1/node-projects/" + ID + "/health")
      return { ok: true, json: async () => ({ health: {
        state: "running", release: RELEASE, ready: true,
      } }) }
    if ((url === "/api/v1/node-projects/" + ID + "/start" ||
         url === "/api/v1/node-projects/" + ID + "/restart") && options?.method === "POST") {
      expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-node-project")
      expect(JSON.parse(String(options.body))).toEqual({ approved: true })
      if (scenario === "publication") return { ok: false, status: 409, json: async () => ({ error: "node-publication-blocks-runtime" }) }
      if (scenario === "refused") return { ok: false, status: 409, json: async () => ({ error: "node-project-operation-refused" }) }
      running = true
      throw new TypeError("Synthetic lost Start reply after commit")
    }
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await screen.findByRole("button", { name: "Resume Node" })
  await user.click(screen.getByRole("button", { name: "Resume Node" }))
  await screen.findByText(/Process: Stopped · Live:/)
  const start = screen.getByRole("button", { name: "Start stopped service" }) as HTMLButtonElement
  expect(start.disabled).toBe(true)
  await user.click(screen.getByLabelText("Approve local Node execution"))
  expect(start.disabled).toBe(false)
  await user.click(start)

  await screen.findByText(scenario === "publication" ? "Runtime change was blocked until public access is confirmed off. Check Public access before trying again." : "Start not confirmed. Refresh this project to check its current state and local address before trying again.")
  expect((screen.getByRole("button", { name: "Start stopped service" }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByLabelText("Approve local Node execution") as HTMLInputElement).checked).toBe(false)
  expect(calls.mock.calls.filter(([url, opts]) => String(url).endsWith("/start") && opts?.method === "POST")).toHaveLength(1)
  expect(running).toBe(scenario === "lost")
})
