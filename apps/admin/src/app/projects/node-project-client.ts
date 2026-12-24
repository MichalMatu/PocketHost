import type { LocalArtifactStage } from "./node-artifact-client"
import { NODE_LOCAL_ARTIFACT_MEDIA } from "@/lib/node-source-import"
import { NODE_SOURCE_SIZE_REFUSAL } from "../../../../../src/shared/node-source-capacity.ts"
import { NODE_EXTRA_SOURCE_BYTES, NODE_EXTRA_SOURCE_TOTAL_BYTES, NODE_ASSET_SOURCE_BYTES } from "../../../../../src/shared/node-source-capacity.ts"
import { HOSTING_INSTALLED_LIMIT } from "../../../../../src/shared/hosting-capacity.ts"
/** Browser-only Node project contracts, source validation and owner-gated API transport. */
import { namedPublicationRefusal } from "../sites/named-publication-errors"
export function validatedExtras(input: unknown): Record<string, string> {
  if (input === undefined) return {}
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid imported frontend file list")
  const result: Record<string, string> = {}
  const names = Object.keys(input).sort()
  if (names.length > 32) throw new Error("Frontend source file budget exceeded")
  let bytes = 0
  for (const name of names) {
    const content = (input as Record<string, unknown>)[name]
    if (name.length > 160 || !(
      /^(?:src|public)\/(?:[A-Za-z0-9_-]+\/){0,6}[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}\.(?:js|jsx|ts|tsx|css|html|json|svg|txt|md)$/.test(name) ||
      /^(?:[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.(?:html|css|js|svg)|public-files\.json|vite\.config\.(?:js|mjs|ts)|tsconfig(?:\.[a-z0-9_-]+)?\.json|postcss\.config\.(?:js|cjs)|tailwind\.config\.(?:js|ts))$/.test(name)
    ) || typeof content !== "string" || !content.trim() || content.includes("\0") ||
       new Blob([content]).size > NODE_EXTRA_SOURCE_BYTES)
      throw new Error("Invalid imported frontend source file")
    bytes += new Blob([name, content]).size
    if (bytes > NODE_EXTRA_SOURCE_TOTAL_BYTES) throw new Error("Frontend source exceeds 192 KiB")
    result[name] = content
  }
  return result
}

export function validatedAssets(input: unknown): Record<string, string> {
  if (input === undefined) return {}
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid frontend binary assets")
  const names = Object.keys(input).sort()
  if (names.length > 12) throw new Error("Frontend binary asset limit exceeded")
  const out: Record<string, string> = {}
  let total = 0
  for (const name of names) {
    const value = (input as Record<string, unknown>)[name]
    if (name.length > 160 ||
      !/^(?:public|src\/assets)\/(?:[A-Za-z0-9_-]+\/){0,5}[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}\.(?:png|jpg|jpeg|webp|gif|ico|woff2)$/.test(name) ||
      typeof value !== "string" || value.length < 16 ||
      value.length > Math.ceil(NODE_ASSET_SOURCE_BYTES / 3) * 4 + 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))
      throw new Error("Invalid frontend binary asset path or encoding")
    const bytes = Math.floor(value.length * 3 / 4) -
      (value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0)
    if (bytes < 12 || bytes > NODE_ASSET_SOURCE_BYTES) throw new Error("Invalid binary asset size")
    total += bytes
    if (total > 512 * 1024) throw new Error("Frontend binary assets exceed 512 KB")
    out[name] = value
  }
  return out
}

export type Project = {
  id: string
  name: string
  kind: "node"
  state: "created" | "source-staged"
  runtime: "not-provisioned"
  activeRelease: null
  candidateRelease: string | null
  previousCandidate: string | null
  deploymentCount: number
  createdAt: string
}
export type RuntimeState = {
  state: "not-provisioned" | "running" | "stopped" | "unknown"
  port: number | null
  lanPort?: number | null
  metrics?: { pid: number; startTicks: string; memoryBytes: number | null; uptimeSeconds: number | null } | null
  desired: "running" | "stopped"
  activeRelease: string | null
  lastGoodRelease: string | null
  previousGoodRelease: string | null
  history: { at: string; action: string; release: string }[]
  healthDecision?: { action: string; reason: string; nextEligibleAtMs: number | null }
}
/** Validate the owned runit runtime report before the UI renders history or release controls. */
export function parseRuntimeState(value: unknown): RuntimeState {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid Node runtime report")
  const runtime = value as Record<string, unknown>
  const release = (input: unknown) =>
    input === null || (typeof input === "string" && /^r-[a-f0-9]{32}$/.test(input))
  const history = runtime.history === undefined ? [] : runtime.history
  if (typeof runtime.state !== "string" ||
      !["not-provisioned", "stopped", "running", "unknown"].includes(runtime.state) ||
      typeof runtime.desired !== "string" ||
      !["stopped", "running"].includes(runtime.desired) ||
      !release(runtime.activeRelease) ||
      (runtime.lastGoodRelease !== undefined && !release(runtime.lastGoodRelease)) ||
      (runtime.previousGoodRelease !== undefined && !release(runtime.previousGoodRelease)) ||
      (runtime.port !== null && runtime.port !== undefined &&
       (!Number.isSafeInteger(runtime.port) || (runtime.port as number) < 1024 ||
        (runtime.port as number) > 65535)) ||
      (runtime.lanPort !== undefined && runtime.lanPort !== null &&
       (runtime.state !== "running" || runtime.lanPort !== runtime.port ||
        !Number.isSafeInteger(runtime.lanPort) || (runtime.lanPort as number) < 19300 || (runtime.lanPort as number) >= 19332)) ||
      !Array.isArray(history) || history.length > 24 ||
      !history.every(entry => entry && typeof entry === "object" && !Array.isArray(entry) &&
        typeof entry.at === "string" && Number.isFinite(Date.parse(entry.at)) &&
        ["start", "update", "stop", "failed", "rollback"].includes(entry.action) &&
        typeof entry.release === "string" && /^r-[a-f0-9]{32}$/.test(entry.release)))
    throw new Error("Invalid Node runtime state")
  const decision = runtime.healthDecision
  if (decision !== undefined &&
      (!decision || typeof decision !== "object" || Array.isArray(decision) ||
       typeof (decision as Record<string, unknown>).action !== "string" ||
       typeof (decision as Record<string, unknown>).reason !== "string" ||
       ((decision as Record<string, unknown>).nextEligibleAtMs !== null &&
        (!Number.isSafeInteger((decision as Record<string, unknown>).nextEligibleAtMs) ||
         ((decision as Record<string, unknown>).nextEligibleAtMs as number) < 0))))
    throw new Error("Invalid Node runtime state")
  const m = runtime.metrics as Record<string, unknown> | null | undefined
  const nonnegative = (n: unknown) => n === null || (Number.isSafeInteger(n) && (n as number) >= 0)
  const metrics = runtime.state === "running" && m && Number.isSafeInteger(m.pid) &&
    (m.pid as number) > 1 && typeof m.startTicks === "string" && /^\d{1,24}$/.test(m.startTicks) &&
    nonnegative(m.memoryBytes) && nonnegative(m.uptimeSeconds)
    ? { pid: m.pid as number, startTicks: m.startTicks, memoryBytes: m.memoryBytes as number | null,
        uptimeSeconds: m.uptimeSeconds as number | null } : null
  return {
    ...(runtime.metrics !== undefined ? { metrics } : {}),
    state: runtime.state as RuntimeState["state"],
    desired: runtime.desired as RuntimeState["desired"],
    port: (runtime.port as number | null | undefined) ?? null,
    lanPort: (runtime.lanPort as number | null | undefined) ?? null,
    activeRelease: runtime.activeRelease as string | null,
    lastGoodRelease: (runtime.lastGoodRelease as string | null | undefined) ?? null,
    previousGoodRelease: (runtime.previousGoodRelease as string | null | undefined) ?? null,
    history: history as RuntimeState["history"],
    ...(decision !== undefined ? { healthDecision: decision as RuntimeState["healthDecision"] } : {}),
  }
}

export type RuntimePlan = {
  release: string | null
  port: number | null
  missingTools: string[]
  nodeVersion: string | null
  npmVersion: string | null
  conflicts: string[]
  dependencyIssues?: string[]
  dependencyCount: number | null
  allowed: boolean
  reason: string
}
export type NodeHealth = {
  state: "not-provisioned" | "stopped" | "running" | "unknown"
  release: string | null
  ready: boolean | null
}
/** Accept literal host health fields only, never stringified status objects. */
export function parseNodeHealth(value: unknown): NodeHealth {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid owned Node health response")
  const report = value as Record<string, unknown>
  if (typeof report.state !== "string" ||
      !["not-provisioned", "stopped", "running", "unknown"].includes(report.state) ||
      (report.ready !== null && typeof report.ready !== "boolean") ||
      (report.release !== null && (typeof report.release !== "string" ||
        !/^r-[a-f0-9]{32}$/.test(report.release))) ||
      // Only a running release can be HTTP-ready. A contradictory response
      // must not make a stopped or unknown process look healthy.
      (report.ready === true && (report.state !== "running" || report.release === null)))
    throw new Error("Invalid owned Node health response")
  return { state: report.state as NodeHealth["state"],
    release: report.release as string | null, ready: report.ready as boolean | null }
}
export type DependencyRow = {
  name: string
  kind: "production" | "development" | "optional"
  declared: string
  locked: string | null
}
export function validDependencyRows(value: unknown, count: number): value is DependencyRow[] | undefined {
  if (value === undefined) return true
  if (!Array.isArray(value) || value.length !== count || value.length > 500) return false
  const keys = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false
    const row = item as Record<string, unknown>
    if (typeof row.name !== "string" || !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(row.name) ||
      row.name.length > 240 || !["production", "development", "optional"].includes(String(row.kind)) ||
      typeof row.declared !== "string" || !row.declared.trim() || row.declared.length > 256 ||
      (row.locked !== null && (typeof row.locked !== "string" || !row.locked.trim() || row.locked.length > 256)))
      return false
    const key = row.kind + ":" + row.name
    if (keys.has(key)) return false
    keys.add(key)
  }
  return true
}
export type DependencyReview = {
  release: string
  status: "not-required" | "review-required" | "prepared" | "blocked"
  dependencyCount: number
  installRequired: boolean
  buildRequired: boolean
  installCommand: string[] | null
  buildCommand: string[] | null
  blockers: string[]
  executed: false
  rows?: DependencyRow[]
}
export type BuildReview = {
  release: string
  status: "not-required" | "requires-dependencies" | "ready-to-build" | "verified" | "blocked"
  buildRequired: boolean
  script: string | null
  dependencyCount: number
  dependenciesPrepared: boolean
  artifactVerified: boolean
  artifact?: { entries: number; bytes: number; files: string[]; truncated: boolean } | null
  blockers: string[]
}
export type RollbackPreflight = {
  release: string | null
  allowed: boolean
  reason: string
}
export type Candidate = {
  id: string
  active: false
  candidate: boolean
  previousCandidate: boolean
  sourceIntegrity: "verified" | "legacy-needs-restaging"
  dependencyPlan: { packageName: string; packageVersion: string; dependencyCount: number; status: "review-required" }
}

/** Fail closed on malformed, duplicated or contradictory host release inventories. */
export function parseCandidates(value: unknown): Candidate[] {
  if (!Array.isArray(value) || value.length > 12)
    throw new Error("Invalid Node release inventory")
  const ids = new Set<string>()
  let current = 0
  let previous = 0
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      throw new Error("Invalid Node release inventory")
    const release = entry as Record<string, unknown>
    const detail = release.dependencyPlan
    if (!detail || typeof detail !== "object" || Array.isArray(detail))
      throw new Error("Invalid Node dependency plan")
    const plan = detail as Record<string, unknown>
    if (typeof release.id !== "string" || !/^r-[a-f0-9]{32}$/.test(release.id) ||
        ids.has(release.id) || release.active !== false ||
        typeof release.candidate !== "boolean" ||
        typeof release.previousCandidate !== "boolean" ||
        (release.candidate === true && release.previousCandidate === true) ||
        typeof release.sourceIntegrity !== "string" ||
        !["verified", "legacy-needs-restaging"].includes(release.sourceIntegrity) ||
        plan.status !== "review-required" ||
        typeof plan.packageName !== "string" || !plan.packageName ||
        plan.packageName.length > 256 ||
        typeof plan.packageVersion !== "string" || !plan.packageVersion ||
        plan.packageVersion.length > 256 ||
        !Number.isSafeInteger(plan.dependencyCount) ||
        (plan.dependencyCount as number) < 0 || (plan.dependencyCount as number) > 500)
      throw new Error("Invalid Node release inventory")
    ids.add(release.id)
    if (release.candidate) current++
    if (release.previousCandidate) previous++
    if (current > 1 || previous > 1)
      throw new Error("Conflicting Node release inventory")
  }
  return value as Candidate[]
}
export const api = "/api/v1/node-projects"
export class NodeProjectValidationError extends Error {}
export class NodePublicationBlocksRuntime extends Error {}
export const disabledMessage = "Node Hosting is not enabled on this panel."
export const intent = "owned-node-project"
export const examplePackage = JSON.stringify({
  name: "my-node-site", version: "1.0.0", type: "module",
  scripts: { start: "node server.mjs" },
}, null, 2)
export const exampleLock = JSON.stringify({
  name: "my-node-site", version: "1.0.0", lockfileVersion: 3,
  packages: { "": { name: "my-node-site", version: "1.0.0" } },
}, null, 2)
export const exampleSource = [
  "import http from 'node:http'",
  "const port = Number(process.env.PORT)",
  "if (!Number.isInteger(port)) throw new Error('PORT must be assigned by PocketHost')",
  "http.createServer((request, response) => {",
  "  if (request.url === '/__pockethost/ready') {",
  "    response.setHeader('X-PocketHost-Ready', process.env.POCKETHOST_READINESS_NONCE ?? '')",
  "    response.end('ready')",
  "    return",
  "  }",
  "  response.setHeader('Content-Type', 'text/plain')",
  "  response.end('Hello from PocketHost Node!')",
  "}).listen(port, '127.0.0.1')",
].join("\n")

export function validProject(value: unknown): value is Project {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const item = value as Partial<Project>
  return typeof item.id === "string" && /^node-[a-f0-9]{32}$/.test(item.id) &&
    typeof item.name === "string" && item.kind === "node" &&
    ["created", "source-staged"].includes(item.state ?? "") &&
    item.runtime === "not-provisioned" && item.activeRelease === null &&
    (item.candidateRelease === null || (typeof item.candidateRelease === "string" && /^r-[a-f0-9]{32}$/.test(item.candidateRelease))) &&
    (item.previousCandidate === null || (typeof item.previousCandidate === "string" && /^r-[a-f0-9]{32}$/.test(item.previousCandidate))) &&
    // The UI submits this value as expectedRevision on source writes.
    Number.isSafeInteger(item.deploymentCount) && (item.deploymentCount as number) >= 0
}
/** A Node source POST is confirmed only when the catalog agrees on its exact revision. */
export function nodeSourceWriteMatchesReadback(
  expectedId: string, receipt: unknown, catalog: readonly Project[],
): boolean {
  if (!validProject(receipt) || receipt.id !== expectedId) return false
  const observed = catalog.find(project => project.id === expectedId)
  return Boolean(observed &&
    observed.id === receipt.id && observed.name === receipt.name &&
    observed.kind === receipt.kind && observed.state === receipt.state &&
    observed.runtime === receipt.runtime && observed.activeRelease === receipt.activeRelease &&
    observed.candidateRelease === receipt.candidateRelease &&
    observed.previousCandidate === receipt.previousCandidate &&
    observed.deploymentCount === receipt.deploymentCount &&
    observed.createdAt === receipt.createdAt)
}

/** Reject ambiguous or oversized catalogs before enabling project selection. */
export function parseProjectCatalog(value: unknown): Project[] {
  if (!Array.isArray(value) || value.length > HOSTING_INSTALLED_LIMIT)
    throw new Error("Invalid Node project registry response")
  const ids = new Set<string>()
  const catalog: Project[] = []
  for (const project of value) {
    if (!validProject(project) || ids.has(project.id))
      throw new Error("Invalid Node project registry response")
    ids.add(project.id)
    catalog.push(project)
  }
  return catalog
}

export async function requestJson(url: string, method?: "POST", body?: unknown, ownerToken = "", signal?: AbortSignal): Promise<Record<string, unknown>> {
  const ownerHeader: Record<string, string> = ownerToken ? { "X-PocketHost-Node-Owner": ownerToken } : {}
  const local = body && typeof body === "object" && (body as { kind?: unknown }).kind === "local-node-artifact"
    ? body as LocalArtifactStage : null
  if (local && (method !== "POST" ||
      !/^node-[a-f0-9]{32}\/stage-artifact$/.test(url.startsWith(api + "/") ? url.slice(api.length + 1) : "") ||
      !(local.frame instanceof Blob) || local.frame.type !== NODE_LOCAL_ARTIFACT_MEDIA ||
      (local.expectedCandidate !== null && !/^r-[a-f0-9]{32}$/.test(local.expectedCandidate)) ||
      !Number.isSafeInteger(local.expectedRevision) || local.expectedRevision < 0 || local.expectedRevision > 30))
    throw new Error("Invalid local artifact stage request.")
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store",
    headers: ownerHeader,
    // GETs must settle; never abort a potentially state-changing POST on a UI timer.
    ...(method ? {} : { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) }),
    ...(method ? {
      method, headers: { ...ownerHeader, "X-PocketHost-Intent": intent,
        ...(local ? { "Content-Type": NODE_LOCAL_ARTIFACT_MEDIA,
          "X-PocketHost-Source-Candidate": local.expectedCandidate ?? "none",
          "X-PocketHost-Source-Revision": String(local.expectedRevision) } :
          body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: local ? local.frame : JSON.stringify(body) }),
    } : {}) })
  if (!response.ok && method === "POST" && url === api + "/named-publications")
    throw await namedPublicationRefusal(response)
  if (response.status === 409 && method === "POST" &&
      /^node-[a-f0-9]{32}\/(deploy|start|stop|restart|rollback)$/.test(url.startsWith(api + "/") ? url.slice(api.length + 1) : "")) {
    const refusal = await response.json().catch(() => null)
    if (refusal?.error === "node-publication-blocks-runtime") throw new NodePublicationBlocksRuntime(
      "Runtime change was blocked until public access is confirmed off. Check Public access before trying again.")
  }
  if (response.status === 400 && method === "POST" && url.endsWith("/stage")) {
    const refusal = await response.json().catch(() => null) as { error?: unknown } | null
    if (refusal?.error === NODE_SOURCE_SIZE_REFUSAL)
      throw new NodeProjectValidationError("Node source exceeds the combined import size limit. Remove unused files or reduce assets, then try again.")
  }
  if (!response.ok && method === "POST" && url === api + "/" && response.status === 400)
    throw new NodeProjectValidationError("Project name rejected by the host. Review the name and try again.")
  if (!response.ok) throw new Error(response.status === 404 && url === api ? disabledMessage :
    response.status === 404 ? "Node project resource not found." :
    response.status === 403 ? "Owner authentication required or Node access denied." :
    response.status === 400 ? "Invalid project input, manifest, lockfile or source." :
    response.status === 409 && (url.endsWith("/stage") || url.endsWith("/restore-candidate"))
      ? "Node source save refused. Refresh project and review the current candidate."
      : method ? "Operation refused by the private host." : "Could not load Node projects. Try Refresh.")
  const value: unknown = await response.json()
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid host response")
  return value as Record<string, unknown>
}
