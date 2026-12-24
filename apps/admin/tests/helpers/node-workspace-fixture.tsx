import { expect, vi } from "vitest"
import { screen } from "@testing-library/react"
import { renderWithToast as render } from "./render-with-toast"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import ProjectsPage from "@/app/projects/page"

export const api = "/api/v1/node-projects"
export const id = "node-" + "a".repeat(32)
export const release = "r-" + "b".repeat(32)
const project = {
  id, name: "Workspace demo", kind: "node", state: "source-staged",
  runtime: "not-provisioned", activeRelease: null, candidateRelease: release,
  previousCandidate: null, deploymentCount: 1, createdAt: "2026-11-25T12:00:00Z",
}
export const findStartButton = () => screen.findByRole("button", { name: "Start", exact: true })

export function setup(path = "/projects", candidateRelease = release, beforeRuntime?: () => Promise<void | number>, beforeHealth?: () => Promise<void>, previousGoodRelease: string | null = null, publicEnabled = false, beforeSource?: () => Promise<void>) {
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
      const captured = runtime()
      const port = await beforeRuntime?.()
      return ok({ runtime: typeof port === "number" ? { ...captured, port } : runtime(), executionEnabled: true })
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
