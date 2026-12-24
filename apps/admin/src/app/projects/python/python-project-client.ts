import { HOSTING_INSTALLED_LIMIT } from "../../../../../../src/shared/hosting-capacity.ts"
import { z } from "zod"
import { namedPublicationRefusal } from "../../sites/named-publication-errors"

const projectId = z.string().regex(/^python-[a-f0-9]{32}$/)
const releaseId = z.string().regex(/^r-[a-f0-9]{32}$/).nullable()
const identity = z.object({
  schema: z.literal(1),
  id: projectId,
  kind: z.literal("python"),
  name: z.string().min(2).max(60),
  createdAt: z.string().refine(value => Number.isFinite(Date.parse(value))),
  candidateRelease: releaseId,
})
const project = identity.extend({
  state: z.enum(["not-provisioned", "running", "stopped", "unknown"]),
  port: z.number().int().min(19400).max(19431).nullable(),
  activeRelease: releaseId,
  lastGoodRelease: releaseId,
  previousGoodRelease: releaseId,
  metrics: z.object({
    pid: z.number().int().min(2), startTicks: z.string().regex(/^\d+$/),
    memoryBytes: z.number().int().nonnegative().nullable(),
    uptimeSeconds: z.number().int().nonnegative().nullable(),
  }).nullable().default(null),
}).refine(value => value.metrics === null || value.state === "running")
.refine(value => value.state === "running" || value.state === "stopped"
  ? value.port !== null && value.activeRelease !== null
  : value.state === "unknown"
    ? (value.port === null) === (value.activeRelease === null)
    : value.port === null && value.activeRelease === null)
const catalogSchema = z.object({
  projects: z.array(project).max(HOSTING_INSTALLED_LIMIT).refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
  accessMode: z.enum(["trusted-lan", "protected"]),
})
const sessionSchema = z.object({
  configured: z.boolean(),
  authorized: z.boolean(),
  mode: z.enum(["trusted-lan", "protected"]),
})

export type PythonProject = z.infer<typeof project>
export type PythonCatalog = z.infer<typeof catalogSchema>
export class PythonPublicationBlocksStop extends Error {}
export class PythonRequestError extends Error {
  readonly status: number
  constructor(status: number) {
    super(status === 404 ? "Python Hosting is not enabled on this panel." :
      status === 403 ? "Owner access required." : status === 400 ? "Project input rejected." :
      "Python host operation could not be confirmed.")
    this.status = status
  }
}

const root = "/api/v1/python-projects"
export class PythonPublicationBlocksStart extends Error {}

export async function request(route: string, token: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(root + route, {
    credentials: "same-origin", cache: "no-store",
    headers: {
      ...(token ? { "X-PocketHost-Node-Owner": token } : {}),
      ...(body === undefined ? {} : {
        "Content-Type": "application/json", "X-PocketHost-Intent": "owned-python-project",
      }),
    },
    ...(body === undefined ? { signal: signal ?? AbortSignal.timeout(30_000) } :
      { method: "POST", body: JSON.stringify(body) }),
  })
  if (!response.ok && body !== undefined && route === "/named-publications")
    throw await namedPublicationRefusal(response)
  if (response.status === 409 && body !== undefined && /^\/python-[a-f0-9]{32}\/stop$/.test(route)) {
    const refusal = await response.json().catch(() => null)
    if (refusal?.error === "python-publication-blocks-runtime") throw new PythonPublicationBlocksStop()
  }
  if (response.status === 409 && body !== undefined && /^\/python-[a-f0-9]{32}\/start$/.test(route)) {
    const refusal = await response.json().catch(() => null)
    if (refusal?.error === "python-publication-blocks-runtime") throw new PythonPublicationBlocksStart()
  }
  if (!response.ok) throw new PythonRequestError(response.status)
  return response.json() as Promise<unknown>
}

export async function readPythonCatalog(token = "", signal?: AbortSignal) {
  return catalogSchema.parse(await request("/", token, undefined, signal))
}

const logReceipt = z.object({ logs: z.object({
  projectId,
  activeRelease: z.string().regex(/^r-[a-f0-9]{32}$/),
  lines: z.array(z.string().max(240)).max(100),
}) })

export function pythonLogBlockReason(current: PythonProject) {
  if (current.state === "not-provisioned") return "Deploy the application to view runtime logs."
  if (current.state === "unknown" || !current.activeRelease)
    return "Refresh to verify application state before reading logs."
  return null
}

export async function readPythonLogs(current: PythonProject, token: string, signal?: AbortSignal) {
  if (pythonLogBlockReason(current)) throw new Error("Python runtime logs are not verified.")
  const value = logReceipt.parse(await request(
    "/" + projectId.parse(current.id) + "/logs", token, undefined, signal,
  )).logs
  if (value.projectId !== current.id || value.activeRelease !== current.activeRelease)
    throw new Error("Python log identity changed.")
  return value.lines
}

export async function readPythonOwner(token = "") {
  return sessionSchema.parse(await request("/owner-session", token))
}

export async function createPythonProject(name: string, token = "") {
  const created = z.object({ project: identity }).parse(await request("/", token, { name })).project
  const catalog = await readPythonCatalog(token)
  const observed = catalog.projects.find(row => row.id === created.id)
  if (!observed || observed.name !== created.name || observed.createdAt !== created.createdAt ||
      observed.candidateRelease !== created.candidateRelease)
    throw new Error("Python project creation not confirmed by catalog.")
  return { project: observed, catalog }
}

export async function archivePythonProject(current: PythonProject, token: string) {
  const result = z.object({ archived: projectId }).parse(await request("/" + projectId.parse(current.id) + "/archive", token, {
    expectedCreatedAt: current.createdAt, expectedName: current.name, expectedCandidate: current.candidateRelease, approved: true,
    ...(current.state === "stopped" ? { expectedActiveRelease: releaseId.parse(current.activeRelease) } : {}),
  }))
  if (result.archived !== current.id) throw new Error("Python archive identity changed.")
  const catalog = await readPythonCatalog(token)
  if (catalog.projects.some(row => row.id === current.id)) throw new Error("Python archive not confirmed.")
  return catalog
}

const sourceSelection = z.object({
  repository: z.string().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  directory: z.string().max(512).regex(/^[A-Za-z0-9._/-]*$/),
}).strict()
export type PythonSourceSelection = z.infer<typeof sourceSelection>
export function readPythonSourceSelection(value: unknown): PythonSourceSelection | null {
  const parsed = sourceSelection.safeParse(value)
  return parsed.success ? parsed.data : null
}
const sourcePath = z.string().min(1).max(512)
const previewSchema = sourceSelection.extend({
  paths: z.array(sourcePath).max(2048),
  bytes: z.number().int().min(0).max(64 * 1024 * 1024),
  plan: z.object({
    entrypoints: z.array(sourcePath).max(6),
    entrypoint: sourcePath.nullable(),
    requirementsFiles: z.array(sourcePath).max(2),
    requirementsFile: sourcePath.nullable(),
    frontend: z.object({ directory: sourcePath, npmLock: z.boolean() }).nullable(),
    issues: z.array(z.string()).max(4),
  }).nullable(),
  frontendBuild: z.string().max(4096).nullable(),
  guestPackageSuggestions: z.array(z.string().regex(/^[a-z0-9][a-z0-9+.-]{0,127}$/)).max(32)
    .refine(value => new Set(value).size === value.length).default([]),
  httpSuggestions: z.object({
    hostEnvironment: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/),
    portEnvironment: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/),
    readinessPath: z.string().max(256).regex(/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]*$/),
  }).refine(value => value.hostEnvironment !== value.portEnvironment).nullable().default(null),
  frontendCommands: z.record(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/),
    z.string().regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/)).refine(value => Object.keys(value).length <= 32).nullable().default(null),
})
export type PythonSourcePreview = z.infer<typeof previewSchema>
export async function previewPythonSource(selection: PythonSourceSelection, token: string) {
  const result = z.object({ preview: previewSchema }).parse(
    await request("/github/preview", token, sourceSelection.parse(selection)),
  ).preview
  if (result.repository !== selection.repository || result.commit !== selection.commit ||
      result.directory !== selection.directory) throw new Error("Python source selection changed.")
  return result
}

export type PythonStageConfig = {
  runtime: {
    source: { entrypoint: string; requirementsFile: string | null; frontendDirectory: string | null }
    profile: "debian12-arm64"
    guestPackages: string[]
    entrypointArgs: string[]
    initializationArgs: string[] | null
  }
  http: { hostEnvironment: string; portEnvironment: string; readinessPath: string }
  data: { layout: "environment"; bindings: { environment: string; path: string; format: "path" | "sqlite-url" }[] }
    | { layout: "persistent-working-root"; paths: string[] }
  frontend: { reviewedBuildScript: string; reviewedCommands: Record<string, string> } | null
  environment: Record<string, string>
}

export async function stagePythonSource(current: PythonProject, preview: PythonSourcePreview, config: PythonStageConfig, token: string) {
  const route = "/" + projectId.parse(current.id)
  const { repository, commit, directory } = preview
  const created = z.object({ project: identity }).parse(await request(route + "/stage", token, {
    repository, commit, directory, expectedCandidate: current.candidateRelease, ...config,
  })).project
  if (created.id !== current.id || !created.candidateRelease || created.candidateRelease === current.candidateRelease)
    throw new Error("Python release staging not confirmed.")
  const details = z.object({ release: sourceSelection.extend({
    id: releaseId, preparation: z.literal("not-prepared"),
  }).strip() }).parse(await request(route + "/releases/" + created.candidateRelease, token)).release
  if (details.id !== created.candidateRelease || details.repository !== repository ||
      details.commit !== commit || details.directory !== directory)
    throw new Error("Python release identity changed.")
  const catalog = await readPythonCatalog(token)
  const observed = catalog.projects.find(row => row.id === current.id)
  if (observed?.candidateRelease !== created.candidateRelease)
    throw new Error("Python staged release not confirmed by catalog.")
  return catalog
}

const dataPath = z.string().min(1).max(512).regex(/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/)
  .refine(value => value.split("/").every(part => part !== "." && part !== ".."))
const releaseData = z.discriminatedUnion("layout", [
  z.object({ layout: z.literal("environment"), bindings: z.array(z.object({
    environment: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/), path: dataPath, format: z.enum(["path", "sqlite-url"]),
  })).max(32) }),
  z.object({ layout: z.literal("persistent-working-root"), paths: z.array(dataPath).max(32) }),
])

const deploymentRelease = sourceSelection.extend({
  id: z.string().regex(/^r-[a-f0-9]{32}$/),
  preparation: z.enum(["not-prepared", "prepared", "unknown"]),
  initializationReviewed: z.boolean(),
  source: z.object({ entrypoint: sourcePath, requirementsFile: sourcePath.nullable(), frontendDirectory: sourcePath.nullable() }),
  profile: z.enum(["debian12-arm64", "termux-native"]),
  guestPackages: z.array(z.string()).max(32),
  data: releaseData.optional(),
}).strip()
export type PythonDeploymentRelease = z.infer<typeof deploymentRelease>
export async function readPythonReleaseInventory(current: PythonProject, token: string) {
  const inventory = z.object({
    project,
    releases: z.array(releaseId.unwrap()).max(12).refine(ids => new Set(ids).size === ids.length),
  }).parse(await request("/" + projectId.parse(current.id) + "/releases", token))
  if (inventory.project.id !== current.id ||
      inventory.project.candidateRelease !== current.candidateRelease ||
      inventory.project.activeRelease !== current.activeRelease ||
      inventory.project.lastGoodRelease !== current.lastGoodRelease ||
      inventory.project.previousGoodRelease !== current.previousGoodRelease ||
      inventory.project.state !== current.state ||
      [current.candidateRelease, current.activeRelease, current.lastGoodRelease, current.previousGoodRelease]
        .some(id => id !== null && !inventory.releases.includes(id)))
    throw new Error("Python release inventory changed.")
  return inventory.releases
}
export async function readPythonRelease(id: string, candidate: string, token: string) {
  const result = z.object({ release: deploymentRelease }).parse(await request(
    "/" + projectId.parse(id) + "/releases/" + releaseId.parse(candidate), token,
  )).release
  if (result.id !== candidate) throw new Error("Python release changed.")
  return result
}
export type PythonDeploymentAction = "prepare" | "provision" | "select" | "select-stored" | "start" | "stop" | "restart" | "rollback" | "recover-start"
export async function applyPythonDeployment(current: PythonProject, action: PythonDeploymentAction,
  token: string, directories: string[] = [], initialize = false, storedRelease?: string) {
  const candidate = current.candidateRelease
  const active = current.activeRelease
  if (current.state === "unknown" && action !== "recover-start" && action !== "stop") throw new Error("Python runtime state is unknown.")
  if (action === "recover-start" && (current.state !== "unknown" || !active || active !== current.lastGoodRelease))
    throw new Error("No verified release to recover.")
  if (action === "select-stored" && (!active || current.state !== "stopped" || !storedRelease || storedRelease === active))
    throw new Error("Stored release selection requires a stopped project.")
  const expected = action === "select-stored" ? releaseId.parse(storedRelease) :
    action === "prepare" || action === "provision" || action === "select" ? candidate : active
  if (!expected) throw new Error("No reviewed Python release.")
  const body = action === "prepare" ? { release: expected, approved: true } :
    action === "provision" ? { release: expected, directories, approved: true } :
    action === "select" ? { release: expected, compatibleData: true, initialize } :
    action === "select-stored" ? { release: expected, expectedRelease: active, compatibleData: true } :
    { expectedRelease: expected, approved: true }
  const receipt = z.object({ project }).parse(await request("/" + projectId.parse(current.id) + "/" + action, token, body)).project
  const sameIdentity = (row: PythonProject) =>
    row.id === current.id && row.name === current.name && row.createdAt === current.createdAt
  if (!sameIdentity(receipt) || (action === "select-stored" && receipt.candidateRelease !== candidate))
    throw new Error("Python operation identity changed.")
  const pendingSupervisor = action === "provision" && receipt.state === "unknown" &&
    receipt.activeRelease === expected && receipt.candidateRelease === expected && receipt.port !== null
  const deadline = performance.now() + 15_000
  let catalog = await readPythonCatalog(token)
  let observed = catalog.projects.find(row => row.id === current.id)
  const sameSelection = (row: PythonProject | undefined) => row !== undefined && sameIdentity(row) &&
    row.activeRelease === receipt.activeRelease && row.candidateRelease === receipt.candidateRelease &&
    row.port === receipt.port
  // A runit scan can take longer than the old two-second readback window.
  // Wait only on the exact receipt; never replay the provisioning POST.
  for (let attempt = 0; pendingSupervisor && observed?.state === "unknown" &&
    sameSelection(observed) && attempt < 30 && performance.now() < deadline; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 500))
    if (performance.now() >= deadline) break
    catalog = await readPythonCatalog(token)
    observed = catalog.projects.find(row => row.id === current.id)
  }
  if (!observed || !sameSelection(observed) ||
      observed.state !== (pendingSupervisor ? "stopped" : receipt.state) || observed.state === "unknown")
    throw new Error("Python operation not confirmed by catalog.")
  if (action === "prepare") {
    if (observed.candidateRelease !== expected ||
        (await readPythonRelease(current.id, expected, token)).preparation !== "prepared")
      throw new Error("Python preparation not confirmed.")
  } else {
    const target = action === "rollback" ? (current.lastGoodRelease !== active ? current.lastGoodRelease : current.previousGoodRelease) : expected
    const desired = action === "start" || action === "restart" || action === "recover-start" ? "running" : "stopped"
    if (!target || observed.activeRelease !== target || observed.state !== desired)
      throw new Error("Python deployment outcome not confirmed.")
  }
  return catalog
}

const healthSchema = z.object({
  projectId, release: releaseId,
  port: z.number().int().min(19400).max(19431).nullable(),
  ready: z.boolean(),
  lanPort: z.number().int().min(19400).max(19431).nullable(),
}).refine(value => (value.lanPort === null || (value.ready && value.lanPort === value.port)) &&
  (!value.ready || (value.port !== null && value.release !== null)))
export type PythonHealth = z.infer<typeof healthSchema>
export async function readPythonHealth(current: PythonProject, token: string, signal?: AbortSignal) {
  const result = z.object({ health: healthSchema }).parse(await request(
    "/" + projectId.parse(current.id) + "/health", token, undefined, signal,
  )).health
  if (result.projectId !== current.id || result.release !== current.activeRelease ||
      result.port !== current.port) throw new Error("Python runtime changed.")
  return result
}
