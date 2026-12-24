import * as React from "react"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh }: { children: React.ReactNode; title?: string; onRefresh?: () => void }) =>
    <main><h1>{title}</h1>{onRefresh && <button onClick={onRefresh}>Refresh</button>}{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"
import { CatalogNavigation } from "./helpers/python-catalog-navigation"

afterEach(() => vi.unstubAllGlobals())

it("captures, verifies and stages only detached Python data snapshots", async () => {
  const id = "python-" + "f".repeat(32)
  const release = "r-" + "b".repeat(32)
  const snapshot = "snapshot-" + "c".repeat(32)
  const metadata = { snapshot, projectId: id, release, createdAt: "2026-12-10T00:00:00Z",
    files: 2, bytes: 42, databaseConsistency: "not-checked" }
  let captured = false
  let fullCaptured = false
  const fullSnapshot = "a".repeat(64)
  const fullRoot = "/api/v1/python-projects/" + id + "/project-backups"
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/python-projects/") return { ok: true, json: async () => ({
      accessMode: "trusted-lan", projects: [{ schema: 1, id, name: "Backup fixture", kind: "python",
        createdAt: metadata.createdAt, candidateRelease: release, state: "stopped", port: 19400,
        activeRelease: release, lastGoodRelease: release, previousGoodRelease: null }],
    }) }
    if (url === fullRoot) {
      if (options?.method === "POST") {
        expect(JSON.parse(String(options.body))).toEqual({ approved: true, archived: false })
        fullCaptured = true
        return { ok: true, json: async () => ({ snapshot: fullSnapshot, projectId: id, scope: "full-project", bytes: 42 }) }
      }
      return { ok: true, json: async () => ({ enabled: true, snapshots: fullCaptured ? [{
        snapshot: fullSnapshot, projectId: id, time: metadata.createdAt, scope: "full-project", logicalBytes: 42,
      }] : [] }) }
    }
    const root = "/api/v1/python-projects/" + id + "/snapshots"
    if (url === root && options?.method !== "POST") return { ok: true, json: async () => ({
      snapshots: captured ? [{ ...metadata, integrity: "not-checked" }] : [],
    }) }
    const body = JSON.parse(String(options?.body))
    if (url === root) {
      expect(body).toEqual({ expectedRelease: release, approved: true })
      captured = true
    } else if (url === root + "/" + snapshot + "/verify") expect(body).toEqual({})
    else if (url === root + "/" + snapshot + "/stage") {
      expect(body).toEqual({ approved: true })
      return { ok: true, json: async () => ({ snapshot: {
        ...metadata, integrity: "byte-verified", staging: "restore-" + "d".repeat(32), restoredLive: false,
      } }) }
    } else throw Error("Unexpected backup request")
    return { ok: true, json: async () => ({ snapshot: { ...metadata, integrity: "byte-verified" } }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=backups"]}><ProjectsPage /></MemoryRouter>)
  const fullCreate = await screen.findByRole("button", { name: "Create backup" })
  await waitFor(() => expect((fullCreate as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(fullCreate)
  await screen.findByText(fullSnapshot.slice(0, 12))
  expect(screen.getByRole("heading", { name: "Legacy data snapshots" })).toBeTruthy()
  const create = await screen.findByRole("button", { name: "Create data snapshot" })
  await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(create)
  const verify = await screen.findByRole("button", { name: "Verify bytes" })
  fireEvent.click(verify)
  await waitFor(() => expect((screen.getByRole("button", { name: "Stage restore copy" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Stage restore copy" }))
  await screen.findByText(/Detached restore copy verified:/)
  expect(screen.getByText(/Database consistency: not checked/)).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([
    fullRoot,
    "/api/v1/python-projects/" + id + "/snapshots",
    "/api/v1/python-projects/" + id + "/snapshots/" + snapshot + "/verify",
    "/api/v1/python-projects/" + id + "/snapshots/" + snapshot + "/stage",
  ])
})

it.each([null, "r-" + "a".repeat(32)])("archives the confirmed draft or source project (%s)", async candidateRelease => {
  const id = "python-" + "7".repeat(32)
  const identity = { schema: 1, id, name: "Archive fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease, state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  let archived = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe("/api/v1/python-projects/" + id + "/archive")
      expect(JSON.parse(String(options.body))).toEqual({ expectedName: identity.name, expectedCreatedAt: identity.createdAt, expectedCandidate: candidateRelease, approved: true })
      archived = true
      return { ok: true, json: async () => ({ archived: id }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: archived ? [] : [identity] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=settings"]}><ProjectsPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole("button", { name: "Archive project" }))
  expect(archived).toBe(false)
  fireEvent.click(await screen.findByRole("button", { name: "Archive", exact: true }))
  await screen.findByText("No Python applications.")
  expect(archived).toBe(true)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("automatically loads the configured GitHub inventory only when opening a Python draft", async () => {
  const id = "python-" + "8".repeat(32)
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/termux-admin?mode=github-account")
      return { ok: true, json: async () => ({ configured: true, login: "fixture" }) }
    if (url === "/api/v1/termux-admin") {
      expect(JSON.parse(String(options?.body))).toEqual({ action: "github-account", name: "inspect" })
      return { ok: true, json: async () => ({ configured: true, login: "fixture",
        repositories: [{ name: "fixture/python", private: true }], complete: true }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    expect(options?.method).not.toBe("POST")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Draft fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: null, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python"]}><ProjectsPage /></MemoryRouter>)
  const row = await screen.findByRole("link", { name: "Draft fixture" })
  expect(screen.getByText("Not deployed")).toBeTruthy()
  // Catalog access observations are separate from opening the GitHub inventory.
  expect(fetcher.mock.calls.filter(([url]) => url === "/api/v1/python-projects/")).toHaveLength(1)
  expect(fetcher.mock.calls.filter(([url]) => url.startsWith("/api/v1/termux-admin"))).toHaveLength(0)
  row.focus()
  await userEvent.setup().keyboard("{Enter}")
  const heading = await screen.findByRole("heading", { name: "Draft fixture" })
  expect(document.activeElement).toBe(heading)
  await screen.findByLabelText("Repository")
  expect(screen.getByLabelText("Python runtime summary").textContent).toContain("Not deployed")
  expect(screen.getByLabelText("Python runtime summary").textContent).toContain("Draft")
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  expect(fetcher.mock.calls.filter(([url]) => url === "/api/v1/termux-admin")).toHaveLength(1)
  expect(fetcher.mock.calls.filter(([url, options]) => url.startsWith("/api/v1/python-projects") && options?.method === "POST")).toHaveLength(0)
})

it("stops first deployment at a failed provision and does not issue a start or retry", async () => {
  const id = "python-" + "9".repeat(32)
  const release = "r-" + "d".repeat(32)
  const row = { schema: 1, id, name: "Failed deployment", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: release, state: "not-provisioned",
    port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  let prepared = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      if (url.endsWith("/prepare")) {
        prepared = true
        return { ok: true, json: async () => ({ project: row }) }
      }
      expect(url).toBe("/api/v1/python-projects/" + id + "/provision")
      return { ok: false, status: 409 }
    }
    if (url.endsWith("/releases/" + release)) return { ok: true, json: async () => ({ release: {
      repository: "fixture/python", commit: "a".repeat(40), directory: "", id: release,
      preparation: prepared ? "prepared" : "not-prepared", profile: "debian12-arm64", guestPackages: [],
      initializationReviewed: false, source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ project: row, releases: [release] }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [row] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id]}><ProjectsPage /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Deploy & start" })
  fireEvent.click(button)
  await screen.findByText("Operation could not be confirmed. Refresh and inspect the host before retrying.")
  expect(screen.getByRole("region", { name: "Operation recovery" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Open Logs" })).toBeNull()
  expect((button as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByRole("tab", { name: "Deployments" }).getAttribute("aria-selected")).toBe("true")
  fireEvent.click(screen.getByRole("tab", { name: "Overview" }))
  fireEvent.click(screen.getByRole("tab", { name: "Deployments" }))
  expect((await screen.findByRole("button", { name: "Deploy & start" }) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url.split("/").pop())).toEqual(["prepare", "provision"])
  expect(screen.queryByRole("button", { name: "Open application" })).toBeNull()
})

it("does not navigate back to an application after the user leaves an in-flight creation", async () => {
  const id = "python-" + "0".repeat(32)
  const identity = { schema: 1, id, name: "Deferred draft", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: null }
  let created = false
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    if (options?.method === "POST") {
      await gate
      created = true
      return { ok: true, json: async () => ({ project: identity }) }
    }
    return { ok: true, json: async () => ({ accessMode: "trusted-lan",
      projects: created ? [{ ...identity, state: "not-provisioned", port: null,
        activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }] : [] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /><CatalogNavigation /></MemoryRouter>)
  fireEvent.change(screen.getByRole("textbox", { name: "Project name" }), { target: { value: identity.name } })
  const create = screen.getByRole("button", { name: "Create project" })
  await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(create)
  await waitFor(() => expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1))
  expect(screen.getByText("Waiting for the host to confirm the new project.")).toBeTruthy()
  expect((screen.getByRole("button", { name: "Creating project…" }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Open catalog" }))
  finish()
  await screen.findByRole("link", { name: identity.name })
  expect(screen.queryByRole("tab", { name: "Source" })).toBeNull()
  expect(screen.getByText("Not deployed")).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("does not read runtime logs for an unprovisioned draft", async () => {
  const id = "python-" + "1".repeat(32)
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    expect(options?.method).not.toBe("POST")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Logs draft", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: null, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=logs"]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("Deploy the application to view runtime logs.")
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(screen.queryByLabelText("Python runit logs")).toBeNull()
})

it("rejects a log receipt for a different release without displaying its content", async () => {
  const id = "python-" + "2".repeat(32)
  const release = "r-" + "a".repeat(32)
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(options?.method).not.toBe("POST")
    if (url.endsWith("/logs")) return { ok: true, json: async () => ({ logs: {
      projectId: id, activeRelease: "r-" + "b".repeat(32), lines: ["Other release log"],
    } }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Logs fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: release, state: "stopped", port: 19400,
      activeRelease: release, lastGoodRelease: release, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=logs"]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("Log read could not be verified. Refresh to try again.")
  expect(screen.queryByText("Other release log")).toBeNull()
  expect(screen.queryByLabelText("Python runit logs")).toBeNull()
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/logs"))).toHaveLength(1)
})

it.each(["running", "unknown", "stopped"] as const)("only archives an exact stopped provisioned Python project (%s)", async state => {
  const id = "python-" + "9".repeat(32)
  const release = "r-" + "a".repeat(32)
  const identity = { schema: 1, id, name: "Deployed fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease: release, state, port: 19400, activeRelease: release, lastGoodRelease: release, previousGoodRelease: null }
  let archived = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      if (url.endsWith("/stop")) {
        expect(identity.state).toBe("unknown")
        expect(JSON.parse(String(options.body))).toEqual({ expectedRelease: release, approved: true })
        identity.state = "stopped"
        return { ok: true, json: async () => ({ project: identity }) }
      }
      expect(url).toBe("/api/v1/python-projects/" + id + "/archive")
      expect(JSON.parse(String(options.body))).toEqual({ expectedName: identity.name, expectedCreatedAt: identity.createdAt,
        expectedCandidate: release, expectedActiveRelease: release, approved: true })
      archived = true
      return { ok: true, json: async () => ({ archived: id }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: archived ? [] : [identity] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=settings"]}><ProjectsPage /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Archive project" })
  if (state !== "stopped") {
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(archived).toBe(false)
    if (state === "running") return
    const stop = screen.getByRole("button", { name: "Stop and verify" })
    const management = button.closest('[data-slot="card"]')
    expect(management && within(management as HTMLElement).getByRole("button", { name: "Stop and verify" })).toBe(stop)
    fireEvent.click(stop)
    await waitFor(() => expect((screen.getByRole("button", { name: "Archive project" }) as HTMLButtonElement).disabled).toBe(false))
  }
  fireEvent.click(screen.getByRole("button", { name: "Archive project" }))
  expect(archived).toBe(false)
  fireEvent.click(await screen.findByRole("button", { name: "Archive", exact: true }))
  await screen.findByText("No Python applications.")
  expect(archived).toBe(true)
})

it.each(["running", "prepare-refused", "settings-unknown", "draft"] as const)("handles a pinned Python repo without unintended writes (%s)", async outcome => {
  const id = "python-" + "2".repeat(32)
  const release = "r-" + "c".repeat(32)
  const pinned = { repository: "fixture/one-click", commit: "a".repeat(40), directory: "" }
  let created = false
  let staged = false
  let preparation = "not-prepared"
  let state = "not-provisioned"
  const row = () => ({ schema: 1, id, name: "one-click", kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease: staged ? release : null, state, port: state === "not-provisioned" ? null : 19400,
    activeRelease: state === "not-provisioned" ? null : release, lastGoodRelease: state === "running" ? release : null,
    previousGoodRelease: null, metrics: null })
  const root = "/api/v1/python-projects/"
  const healthGate = Promise.resolve()
  const writes: string[] = []
  const result = (value: unknown) => ({ ok: true, json: async () => value })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === root + "github/preview") return result({ preview: {
      ...pinned, paths: ["server.py", "requirements.txt"], bytes: 42, frontendBuild: null,
      plan: { entrypoints: ["server.py"], entrypoint: "server.py", requirementsFiles: ["requirements.txt"],
        requirementsFile: "requirements.txt", frontend: null, issues: [] },
      httpSuggestions: outcome === "settings-unknown" ? null :
        { hostEnvironment: "HOST", portEnvironment: "PORT", readinessPath: "/health" },
    } })
    if (url === root + id + "/releases") return result({ project: row(), releases: staged ? [release] : [] })
    if (url === root + id + "/releases/" + release) return result({ release: {
      ...pinned, id: release, preparation, profile: "debian12-arm64", guestPackages: [], initializationReviewed: false,
      source: { entrypoint: "server.py", requirementsFile: "requirements.txt", frontendDirectory: null },
    } })
    if (url === root + id + "/health") {
      await healthGate
      return result({ health: { projectId: id, release, port: 19400, ready: true, lanPort: 19400 } })
    }
    if (options?.method !== "POST") {
      expect(url).toBe(root)
      return result({ accessMode: "trusted-lan", projects: created ? [row()] : [] })
    }
    const body = JSON.parse(String(options.body))
    const action = url === root ? "create" : url.split("/").at(-1)!
    writes.push(action)
    if (action === "create") { expect(body.name).toBe("one-click"); created = true }
    else if (action === "stage") {
      expect(body).toMatchObject({ ...pinned, expectedCandidate: null, http: {
        hostEnvironment: "HOST", portEnvironment: "PORT", readinessPath: "/health",
      } })
      staged = true
    } else if (action === "prepare") {
      if (outcome === "prepare-refused") { preparation = "unknown"; return { ok: false, status: 409 } }
      preparation = "prepared"
    } else if (action === "provision") state = "stopped"
    else if (action === "start") state = "running"
    else throw Error("Unexpected operation")
    return result({ project: row() })
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={[{ pathname: "/projects/new", search: "?runtime=python", state: pinned }]}><ProjectsPage /></MemoryRouter>)
  if (outcome === "settings-unknown") {
    await screen.findByText("PocketHost could not determine all launch settings for this repository.")
    expect(screen.queryByRole("button", { name: "Run application" })).toBeNull()
    expect(writes).toEqual([])
    return
  }
  const run = await screen.findByRole("button", { name: "Run application" })
  expect(writes).toEqual([])
  expect(screen.queryByRole("textbox", { name: "Project name" })).toBeNull()
  if (outcome === "draft") {
    const draft = screen.getByRole("button", { name: "Create draft" })
    fireEvent.click(draft)
    fireEvent.click(draft)
    await screen.findByRole("heading", { name: "one-click" }, { timeout: 5000 })
    expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
    expect(writes).toEqual(["create"])
    return
  }
  fireEvent.click(run)
  fireEvent.click(run)
  if (outcome === "prepare-refused") {
    await screen.findByRole("heading", { name: "one-click" })
    expect(screen.getByRole("tab", { name: "Deployments" }).getAttribute("aria-selected")).toBe("true")
    expect(screen.queryByRole("button", { name: "Open application" })).toBeNull()
    expect(writes).toEqual(["create", "stage", "prepare"])
    return
  }
  await screen.findByText("HTTP readiness: Ready")
  expect((screen.getByRole("button", { name: "Open application" }) as HTMLButtonElement).disabled).toBe(false)
  expect(writes).toEqual(["create", "stage", "prepare", "provision", "start"])
})

it.each([false, true])("checks Python applications without a duplicate after a lost create reply (refresh first: %s)", async refreshFirst => {
  const identity = { schema: 1, id: "python-" + "7".repeat(32), name: "Maybe created", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: null, state: "not-provisioned", port: null,
    activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  let posted = false
  let reads = 0
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    if (options?.method === "POST") {
      posted = true
      return { ok: false, status: 503 }
    }
    reads++
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: posted ? [identity] : [] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /></MemoryRouter>)
  const input = screen.getByRole("textbox", { name: "Project name" })
  fireEvent.change(input, { target: { value: identity.name } })
  const create = screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement
  await waitFor(() => expect(create.disabled).toBe(false))
  fireEvent.click(create)
  await screen.findByText("This application may already exist. Check applications before trying again.")
  if (refreshFirst) {
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(reads).toBe(2))
  }
  expect(create.disabled).toBe(true)
  fireEvent.click(create)
  fireEvent.click(screen.getByRole("button", { name: "Check applications" }))
  expect(await screen.findByRole("link", { name: identity.name })).toBeTruthy()
  const add = screen.getByRole("button", { name: "Add application" }) as HTMLButtonElement
  await waitFor(() => expect(add.disabled).toBe(false))
  fireEvent.click(add)
  const next = screen.getByRole("textbox", { name: "Project name" }) as HTMLInputElement
  expect(next.value).toBe("")
  fireEvent.change(next, { target: { value: "A distinct application" } })
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})
