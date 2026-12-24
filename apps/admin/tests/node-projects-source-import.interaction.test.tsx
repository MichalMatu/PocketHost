import { compressedZip } from "./helpers/node-zip-fixture"
import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { render as renderBase, screen, within, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))
import ProjectsPage from "./helpers/node-project-workflow-harness"
import { Toaster } from "@/components/ui/toast"
import { useNodeProjectController } from "@/app/projects/state/use-node-project-controller"
import { NodeInitialSetupView } from "@/app/projects/views/node-initial-setup-view"
import { verifiedArtifactReview, verifiedCompactCandidate } from "@/app/projects/node-artifact-client"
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

async function unlockNodeOwner() {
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
  const tokenInput = await screen.findByLabelText("Owner token")
  await user.click(tokenInput)
  await user.paste(OWNER_TOKEN)
  expect((tokenInput as HTMLInputElement).value).toBe(OWNER_TOKEN)
  await user.click(screen.getByRole("button", { name: "Unlock management" }))
  await screen.findByText("Owner access unlocked.")
}

it("imports a pinned GitHub frontend bundle and preserves it in the staged release", async () => {
  const user = userEvent.setup()
  const extras = {
    "index.html": "<main>Hello</main>",
    "src/main.tsx": "document.body.textContent = 'Hello'",
    "vite.config.ts": "export default {}",
  }
  const assets = { "public/logo.png": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=" }
  const manifest = {
    name: "frontend-node", version: "1.0.0", scripts: {
      start: "node server.mjs", build: "vite build",
    },
  }
  const lock = {
    name: "frontend-node", version: "1.0.0", lockfileVersion: 3,
    packages: { "": { name: "frontend-node", version: "1.0.0" } },
    description: "x".repeat(340 * 1024),
  }
  const serverSource = "// " + "x".repeat(70 * 1024) + "\nconsole.log('frontend entrypoint')"
  let project = {
    id: ID, name: "Frontend import", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
    previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-09T12:00:00Z",
  }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects")
      return { ok: true, json: async () => ({ projects: [project] }) }
    if (url.endsWith("/releases"))
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime"))
      return { ok: true, json: async () => ({ runtime: {
        state: "not-provisioned", desired: "stopped", port: null,
        activeRelease: null, lastGoodRelease: null,
        previousGoodRelease: null, history: [],
      }, executionEnabled: false }) }
    if (url.endsWith("/plan"))
      return { ok: true, json: async () => ({ plan: {
        release: project.candidateRelease, port: null, missingTools: [], conflicts: [],
        dependencyCount: 0, allowed: false, reason: "build-artifact-not-verified",
      }, executionEnabled: false }) }
    if (url === "/api/v1/node-projects/github/preview") {
      expect(JSON.parse(String(options?.body))).toEqual({ repository: "example/frontend-node" })
      return { ok: true, json: async () => ({ preview: {
        repository: "example/frontend-node", commit: "a".repeat(40),
        source: { packageJson: manifest, packageLock: lock, serverSource, extraFiles: extras,
          assetFiles: assets },
        plan: { dependencyCount: 0, commands: { build: ["npm", "run", "build"] } },
      } }) }
    }
    if (url.endsWith("/stage") && options?.method === "POST") {
      expect(JSON.parse(String(options.body))).toEqual({
        packageJson: manifest, packageLock: lock, serverSource, extraFiles: extras,
        assetFiles: assets, expectedCandidate: null, expectedRevision: 0,
      })
      project = { ...project, state: "source-staged", candidateRelease: RELEASE,
        deploymentCount: 1 }
      return { ok: true, json: async () => ({ project, unchanged: false }) }
    }
    if (url.endsWith("/source"))
      return { ok: true, json: async () => ({ source: {
        release: RELEASE, manifest: JSON.stringify(manifest),
        lockfile: JSON.stringify(lock), serverSource, extraFiles: extras, assetFiles: assets,
      } }) }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await user.click(await screen.findByRole("button", { name: "Frontend import" }))
  await screen.findByText(/Process: Not deployed · Live:/)
  const repositoryInput = screen.getByLabelText("Public GitHub repository") as HTMLInputElement
  await user.click(repositoryInput)
  await user.paste("example/frontend-node")
  expect(repositoryInput.value).toBe("example/frontend-node")
  await user.click(screen.getByRole("button", { name: "Load GitHub source" }))
  await screen.findByText(/contains changes. Review and stage/)
  expect(screen.getByLabelText("Imported frontend files").textContent)
    .toContain("src/main.tsx")
  expect(screen.getByLabelText("Imported binary assets").textContent)
    .toContain("public/logo.png")
  expect(screen.getByLabelText("GitHub source changes").textContent)
    .toContain("Frontend files: 3")
  expect(screen.getByLabelText("GitHub source changes").textContent)
    .toContain("Binary assets: 1")
  await user.click(screen.getByRole("button", { name: "Validate and stage source" }))
  await screen.findByText("Source candidate staged. Review the execution plan before deploying.")
  await user.click(screen.getByRole("button", { name: "Load staged source" }))
  await screen.findByText("Verified staged source loaded into editor; no process changed.")
  expect(screen.getByLabelText("Imported frontend files").textContent)
    .toContain("index.html")
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/stage"))).toHaveLength(1)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/deploy"))).toHaveLength(0)
})


it("loads JSON API only after explicit confirmation, without staging or starting", async () => {
  const user = userEvent.setup()
  const project = {
    id: ID, name: "Starter fixture", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
    previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-09T12:00:00Z",
  }
  const calls = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/node-projects")
      return { ok: true, json: async () => ({ projects: [project] }) }
    if (url.endsWith("/releases"))
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime"))
      return { ok: true, json: async () => ({ runtime: {
        state: "not-provisioned", desired: "stopped", port: null,
        activeRelease: null, lastGoodRelease: null, previousGoodRelease: null, history: [],
      }, executionEnabled: false }) }
    if (url.endsWith("/plan"))
      return { ok: true, json: async () => ({ plan: {
        release: null, port: null, missingTools: [], conflicts: [],
        dependencyCount: 0, allowed: false, reason: "no-candidate",
      }, executionEnabled: false }) }
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await user.click(await screen.findByRole("button", { name: "Starter fixture" }))
  await screen.findByText(/Process: Not deployed · Live:/)
  const editor = screen.getByLabelText("server.mjs") as HTMLTextAreaElement
  const original = editor.value
  const load = screen.getByRole("button", { name: "Load JSON API starter" })
  await user.click(load)
  const dialog = await screen.findByRole("dialog", { name: "Load JSON API starter" })
  expect(editor.value).toBe(original)
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
  expect(editor.value).toBe(original)
  await user.click(load)
  await user.click(within(await screen.findByRole("dialog", { name: "Load JSON API starter" })).getByRole("button", { name: "Replace draft" }))
  expect(editor.value).toContain("/api/status")
  expect(editor.value).toContain("127.0.0.1")
  const manifest = JSON.parse((screen.getByLabelText("package.json") as HTMLTextAreaElement).value)
  const lock = JSON.parse((screen.getByLabelText("package-lock.json") as HTMLTextAreaElement).value)
  expect(lock.packages[""].name).toBe(manifest.name)
  expect(lock.packages[""].version).toBe(manifest.version)
  expect(calls.mock.calls.some(([url]) => /\/(stage|deploy|start)$/.test(String(url)))).toBe(false)
})

const compactSelection = { repository: "example/large-node", commit: "c".repeat(40), directory: "" }
const compactFiles = ["package-lock.json", "package.json", "server.mjs", ...Array.from({ length: 60 }, (_, i) =>
  "src/module-" + String(i).padStart(2, "0") + ".js")].map((relative, i) => ({
  relative, bytes: i < 3 ? 100 : 24 * 1024, gitSha: i.toString(16).padStart(40, "0"),
}))
const compactInventory = { ...compactSelection, kind: "artifact", inventoryDigest: "d".repeat(64),
  bytes: compactFiles.reduce((sum, file) => sum + file.bytes, 0), files: compactFiles }
const compactReadback = { kind: "artifact", release: RELEASE, revision: 1,
  files: compactFiles.map(file => ({ ...file, sha256: "e".repeat(64) })) }

function CompactWizardFixture({ artifactOnly = false }: { artifactOnly?: boolean }) {
  const c = useNodeProjectController(ID)
  return <Toaster>{c.selected && c.catalogState === "ready" && !c.initialInspectionPending
    ? <NodeInitialSetupView controller={{ ...c, selected: c.selected }} selection={artifactOnly ? { ...compactSelection, artifactOnly: true } : compactSelection}
        onCheck={() => {}} onExit={() => {}} onOpen={() => {}} refreshVersion={0} />
    : <p>Loading fixture</p>}</Toaster>
}

it("validates the reviewed compact inventory shape and refuses stale or ambiguous readback", () => {
  expect(verifiedArtifactReview(compactInventory, compactSelection).files).toHaveLength(63)
  expect(verifiedCompactCandidate(compactReadback, RELEASE, 1).files).toHaveLength(63)
  expect(() => verifiedCompactCandidate(compactReadback, RELEASE, 2)).toThrow()
  const alternate = compactReadback.files.map(file => file.relative === "server.mjs" ? { ...file, relative: "server.js" } : file)
  expect(verifiedCompactCandidate({ ...compactReadback, files: alternate }, RELEASE, 1).files).toHaveLength(63)
  expect(() => verifiedCompactCandidate({ ...compactReadback, files: alternate.map(file => file.relative === "server.js" ? { ...file, relative: "src/server.js" } : file) }, RELEASE, 1)).toThrow()
  expect(() => verifiedCompactCandidate({ ...compactReadback, files: [...alternate.slice(0, -1), { ...alternate[2]!, relative: "another.js" }] }, RELEASE, 1)).toThrow()
  expect(() => verifiedArtifactReview({ ...compactInventory, bytes: 0 }, compactSelection)).toThrow()
  expect(() => verifiedArtifactReview({ ...compactInventory, files: [compactFiles[0], ...compactFiles] }, compactSelection)).toThrow()
})

it.each([[false, false], [true, false], [false, true]] as const)("reconciles pinned source after lost reply (immediate read fails: %s, direct root: %s)", async (failImmediateRead, direct) => {
  const user = userEvent.setup()
  const variant = (relative: string) => direct && relative === "server.mjs" ? "server.js" : relative
  const inventory = { ...compactInventory, files: compactInventory.files.map(file => ({ ...file, relative: variant(file.relative) })) }
  const readback = { ...compactReadback, files: compactReadback.files.map(file => ({ ...file, relative: variant(file.relative) })) }
  let gitAvailable = true, sourceReads = 0
  let project = { id: ID, name: "Large draft", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
    previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-09T12:00:00Z" }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects") return { ok: true, json: async () => ({ projects: [project], accessMode: "trusted-lan" }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime")) return { ok: true, json: async () => ({ runtime: {
      state: "not-provisioned", desired: "stopped", port: null, activeRelease: null,
      lastGoodRelease: null, previousGoodRelease: null, history: [],
    }, executionEnabled: false }) }
    if (url.endsWith("/plan")) return { ok: true, json: async () => ({ plan: {
      release: project.candidateRelease, port: null, missingTools: [], conflicts: [],
      dependencyCount: 0, allowed: false, reason: "build-artifact-not-verified",
    }, executionEnabled: false }) }
    if (url === "/api/v1/node-projects/github/preview") {
      if (!gitAvailable) return { ok: false, status: 503 }
      const body = JSON.parse(String(options?.body))
      if (body.artifact !== true) { expect(direct).toBe(false); expect(body).toEqual(compactSelection); return { ok: false, status: 400 } }
      expect(body).toEqual({ ...compactSelection, artifact: true })
      return { ok: true, json: async () => ({ preview: inventory }) }
    }
    if (url.endsWith("/stage-artifact")) {
      expect(options?.method).toBe("POST")
      expect(JSON.parse(String(options?.body))).toEqual({ ...compactSelection,
        inventoryDigest: compactInventory.inventoryDigest, expectedCandidate: null, expectedRevision: 0 })
      project = { ...project, state: "source-staged", candidateRelease: RELEASE, deploymentCount: 1 }
      gitAvailable = false
      throw new Error("stage response lost after commit")
    }
    if (url.endsWith("/source")) {
      sourceReads++
      if (failImmediateRead && sourceReads === 1) return { ok: false, status: 503 }
      return { ok: true, json: async () => ({ source: readback }) }
    }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><CompactWizardFixture artifactOnly={direct} /></MemoryRouter>)
  await user.click(await screen.findByRole("button", { name: "Load selected repository" }))
  if (!direct) await user.click(await screen.findByRole("button", { name: "Review larger source" }))
  else expect(screen.queryByRole("button", { name: "Review larger source" })).toBeNull()
  await screen.findByText("63 files reviewed. Validate and stage the selected inventory.")
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/stage-artifact"))).toHaveLength(0)
  await user.click(screen.getByRole("button", { name: "Validate and continue" }))
  if (failImmediateRead) {
    await user.click(await screen.findByRole("button", { name: "Check staged source" }))
    expect(sourceReads).toBeGreaterThanOrEqual(2)
  }
  await screen.findByText("Prepare application")
  expect(project.candidateRelease).toBe(RELEASE)
  expect(project.activeRelease).toBeNull()
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/github/preview"))).toHaveLength(direct ? 1 : 2)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/stage-artifact"))).toHaveLength(1)
  expect(calls.mock.calls.some(([url]) => String(url).endsWith("/source"))).toBe(true)
  expect(calls.mock.calls.some(([url]) => /\/(deploy|start|stage)$/.test(String(url)))).toBe(false)
})

it("reopens compact source and stages a distinct ordinary update once while retaining candidate and running release", async () => {
  const user = userEvent.setup()
  const ACTIVE = "r-" + "f".repeat(32), NEXT = "r-" + "9".repeat(32)
  const manifest = { name: "small-node", version: "1.0.0", scripts: { start: "node server.mjs" } }
  const lock = { name: "small-node", version: "1.0.0", lockfileVersion: 3, packages: { "": { name: "small-node", version: "1.0.0" } } }
  const serverSource = "console.log('distinct small source')"
  let project = { id: ID, name: "Compact candidate", kind: "node", state: "source-staged",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: RELEASE,
    previousCandidate: ACTIVE, deploymentCount: 2, createdAt: "2026-11-09T12:00:00Z" }
  const running = { state: "running", desired: "running", port: 18890, activeRelease: ACTIVE,
    lastGoodRelease: ACTIVE, previousGoodRelease: null, history: [] }
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects") return { ok: true, json: async () => ({ projects: [project] }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime")) return { ok: true, json: async () => ({ runtime: running, executionEnabled: false }) }
    if (url.endsWith("/plan")) return { ok: true, json: async () => ({ plan: {
      release: project.candidateRelease, port: null, missingTools: [], conflicts: [],
      dependencyCount: 0, allowed: false, reason: "build-artifact-not-verified",
    }, executionEnabled: false }) }
    if (url.endsWith("/source")) return { ok: true, json: async () => ({ source: project.candidateRelease === RELEASE ? { ...compactReadback, revision: 2 } : {
      release: NEXT, manifest: JSON.stringify(manifest), lockfile: JSON.stringify(lock), serverSource,
      extraFiles: {}, assetFiles: {},
    } }) }
    if (url === "/api/v1/node-projects/github/preview") {
      expect(JSON.parse(String(options?.body))).toEqual({ repository: "example/small-node" })
      return { ok: true, json: async () => ({ preview: { repository: "example/small-node", commit: "a".repeat(40),
        source: { packageJson: manifest, packageLock: lock, serverSource },
        plan: { dependencyCount: 0, commands: { build: null } } } }) }
    }
    if (url.endsWith("/stage") && options?.method === "POST") {
      expect(JSON.parse(String(options.body))).toEqual({ packageJson: manifest, packageLock: lock, serverSource,
        expectedCandidate: RELEASE, expectedRevision: 2 })
      project = { ...project, candidateRelease: NEXT, previousCandidate: RELEASE, deploymentCount: 3 }
      return { ok: true, json: async () => ({ project, unchanged: false }) }
    }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await unlockNodeOwner()
  await user.click(await screen.findByRole("button", { name: "Compact candidate" }))
  await user.click(await screen.findByRole("button", { name: "Load staged source" }))
  await screen.findByLabelText("Verified artifact inventory")
  expect(screen.queryByLabelText("server.mjs")).toBeNull()
  const input = screen.getByLabelText("Public GitHub repository")
  await user.click(input)
  await user.paste("example/small-node")
  await user.click(screen.getByRole("button", { name: "Check GitHub updates" }))
  await screen.findByText(/Exact comparison unavailable; review and stage/)
  expect(screen.getByLabelText("GitHub source changes").textContent).toContain("Exact comparison unavailable")
  await user.click(screen.getByRole("button", { name: "Validate and stage source" }))
  await screen.findByText("Source candidate staged. Review the execution plan before deploying.")
  expect(running.activeRelease).toBe(ACTIVE)
  expect(project.activeRelease).toBeNull()
  expect(project.deploymentCount).toBe(3)
  expect(calls.mock.calls.some(([url]) => String(url).endsWith("/runtime"))).toBe(true)
  expect(project.previousCandidate).toBe(RELEASE)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/stage"))).toHaveLength(1)
  expect(calls.mock.calls.some(([url]) => /\/(deploy|start|stage-artifact)$/.test(String(url)))).toBe(false)
})

function LocalArtifactWizardFixture() {
  const c = useNodeProjectController(ID)
  return <Toaster>{c.selected && c.catalogState === "ready" && !c.initialInspectionPending
    ? <NodeInitialSetupView controller={{ ...c, selected: c.selected }}
        onCheck={() => {}} onExit={() => {}} onOpen={() => {}} refreshVersion={0} />
    : <p>Loading fixture</p>}</Toaster>
}

function localArtifactFolder(entrypoint = "server.mjs") {
  const manifest = { name: "local-large", version: "1.0.0", scripts: { start: "node " + entrypoint } }
  const lock = { name: "local-large", version: "1.0.0", lockfileVersion: 3, packages: { "": { name: "local-large", version: "1.0.0" } } }
  const records = new Map([
    ["package.json", JSON.stringify(manifest, null, 2)],
    ["package-lock.json", JSON.stringify(lock, null, 2)],
    [entrypoint, "console.log('local original')"],
    ...Array.from({ length: entrypoint === "server.mjs" ? 60 : 0 }, (_, i): [string, string] => ["src/module-" + i + ".js", "/*" + "x".repeat(24 * 1024) + "*/"]),
  ])
  return { records, files: [...records].map(([path, text]) => {
    const file = new File([text], path.split("/").at(-1)!)
    Object.defineProperty(file, "webkitRelativePath", { value: "local-large/" + path })
    return file
  }) }
}

it.each([["folder", false, "server.mjs"], ["folder", true, "server.mjs"], ["zip", false, "server.mjs"], ["folder", false, "server.js"], ["zip", false, "server.cjs"]] as const)("reviews a local %s artifact and stages once (lost reply %s, entry %s)", async (sourceMethod, lostReply, entrypoint) => {
  const user = userEvent.setup()
  const realCrypto = globalThis.crypto
  vi.stubGlobal("crypto", {
    getRandomValues: realCrypto.getRandomValues.bind(realCrypto),
    ...(typeof realCrypto.randomUUID === "function" ? { randomUUID: realCrypto.randomUUID.bind(realCrypto) } : {}),
    subtle: undefined,
  })
  const { records, files } = localArtifactFolder(entrypoint)
  expect(records.size).toBe(entrypoint === "server.mjs" ? 63 : 3)
  let project: { id: string; name: string; kind: string; state: string; runtime: string; activeRelease: string | null; candidateRelease: string | null; previousCandidate: string | null; deploymentCount: number; createdAt: string } = {
    id: ID, name: "Local larger draft", kind: "node", state: "created", runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
    previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-09T12:00:00Z",
  }
  let readback: unknown
  let sourceReads = 0
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url === "/api/v1/node-projects") return { ok: true, json: async () => ({ projects: [project], accessMode: "trusted-lan" }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime")) return { ok: true, json: async () => ({ runtime: {
      state: "not-provisioned", desired: "stopped", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null, history: [],
    }, executionEnabled: false }) }
    if (url.endsWith("/plan")) return { ok: true, json: async () => ({ plan: {
      release: project.candidateRelease, port: null, missingTools: [], conflicts: [],
      dependencyCount: 0, allowed: false, reason: "build-artifact-not-verified",
    }, executionEnabled: false }) }
    if (url.endsWith("/stage-artifact")) {
      expect(options?.method).toBe("POST")
      expect(options?.credentials).toBe("same-origin")
      const headers = new Headers(options?.headers)
      expect(headers.get("Content-Type")).toBe("application/vnd.pockethost.source-artifact.v1")
      expect(headers.get("X-PocketHost-Intent")).toBe("owned-node-project")
      expect(headers.get("X-PocketHost-Source-Candidate")).toBe("none")
      expect(headers.get("X-PocketHost-Source-Revision")).toBe("0")
      expect(options?.body).toBeInstanceOf(Blob)
      const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = reject
        reader.readAsArrayBuffer(options!.body as Blob)
      })
      const length = new DataView(bytes).getUint32(0)
      const manifest: { relative: string; bytes: number; sha256?: string }[] =
        JSON.parse(new TextDecoder().decode(bytes.slice(4, length + 4)))
      expect(manifest).toHaveLength(records.size)
      expect(manifest.map(file => file.relative).sort()).toEqual([...records.keys()].sort())
      expect(manifest.every(file => file.sha256 === undefined)).toBe(true)
      let offset = 4 + length
      for (const entry of manifest) {
        expect(new TextDecoder().decode(bytes.slice(offset, offset + entry.bytes))).toBe(records.get(entry.relative))
        offset += entry.bytes
      }
      expect(offset).toBe(bytes.byteLength)
      readback = { kind: "artifact", release: RELEASE, revision: 1,
        files: manifest.map((file, i) => ({ ...file, gitSha: i.toString(16).padStart(40, "0"), sha256: "e".repeat(64) })) }
      project = { ...project, state: "source-staged", candidateRelease: RELEASE, deploymentCount: 1 }
      if (lostReply) throw new Error("stage response lost after commit")
      return { ok: true, json: async () => ({ project }) }
    }
    if (url.endsWith("/source")) { sourceReads++; return { ok: true, json: async () => ({ source: readback }) } }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", calls)
  render(<MemoryRouter><LocalArtifactWizardFixture /></MemoryRouter>)
  const method = await screen.findByLabelText("Source")
  await user.selectOptions(method, sourceMethod)
  if (sourceMethod === "folder") {
    await user.upload(await screen.findByLabelText("Load Node project folder"), files)
  } else {
    const entries = [...records].map(([name, text]) => ({ name: "local-large/" + name, data: new TextEncoder().encode(text) }))
    await user.upload(await screen.findByLabelText("Load Node project ZIP"), compressedZip(entries, undefined, true))
  }
  await screen.findByLabelText("Verified artifact inventory")
  expect(screen.getByLabelText("Verified artifact inventory").textContent).toContain(records.size + " files")
  expect(calls.mock.calls.some(([url]) => /\/(deploy|start|stage|stage-artifact)$/.test(String(url)))).toBe(false)
  if (sourceMethod === "folder") {
    await user.selectOptions(method, "zip")
    await user.upload(await screen.findByLabelText("Load Node project ZIP"), new File(["invalid"], "bad.zip"))
    await user.click(within(await screen.findByRole("dialog", { name: "Replace source draft" })).getByRole("button", { name: "Replace draft" }))
    await screen.findAllByText(/Choose a Node ZIP archive up to 9 MiB/)
    expect(screen.getByLabelText("Verified artifact inventory").textContent).toContain(records.size + " files")
    expect(calls.mock.calls.some(([url]) => /\/(deploy|start|stage|stage-artifact)$/.test(String(url)))).toBe(false)
  }
  await user.click(screen.getByRole("button", { name: "Validate and stage source" }))
  if (lostReply) {
    await screen.findAllByText(/Node artifact stage is unconfirmed/)
    expect((screen.getByRole("button", { name: "Validate and stage source" }) as HTMLButtonElement).disabled).toBe(true)
    const previousReads = sourceReads
    await user.click(screen.getByRole("button", { name: "Check staged source" }))
    await screen.findAllByText(/Node artifact stage is unconfirmed/)
    await waitFor(() => expect(sourceReads).toBeGreaterThan(previousReads))
    expect(screen.getByLabelText("Verified artifact inventory").textContent).toContain(records.size + " files")
  } else {
    await screen.findByText("Prepare application")
  }
  expect(project.candidateRelease).toBe(RELEASE)
  expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/stage-artifact"))).toHaveLength(1)
  expect(calls.mock.calls.some(([url]) => /\/(deploy|start|stage)$/.test(String(url)))).toBe(false)
})
