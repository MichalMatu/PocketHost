import { HOSTING_INSTALLED_LIMIT } from "../../../../src/shared/hosting-capacity.ts"
import { z } from "zod"

const siteId = z.string().regex(/^site-[a-f0-9]{32}$/)
const revision = z.string().regex(/^r-[a-f0-9]{32}$/)
const deployment = z.object({
  at: z.string().max(40),
  action: z.enum(["publish", "rollback", "restore", "prune"]),
  from: revision.nullable(),
  to: revision,
}).strict()

export const fleetSiteSchema = z.object({
  id: siteId,
  name: z.string().min(2).max(60),
  kind: z.literal("static-site"),
  state: z.enum(["stopped", "running", "unknown"]),
  port: z.number().int().min(1024).max(65535),
  activeRelease: revision.nullable(),
  previousRelease: revision.nullable(),
  canRollback: z.boolean(),
  pid: z.number().int().min(2).nullable(),
  startTicks: z.string().regex(/^\d+$/).max(40).nullable(),
  fileCount: z.number().int().min(0).max(100),
  bytes: z.number().int().min(0).max(8 * 1024 * 1024),
  releases: z.number().int().min(0).max(16),
  memoryBytes: z.number().int().min(0).nullable(),
  uptimeSeconds: z.number().int().min(0).nullable(),
  healthy: z.boolean().nullable(),
  history: z.array(deployment).max(25),
}).strict().superRefine((site, ctx) => {
  if (site.canRollback !== (site.previousRelease !== null)) {
    ctx.addIssue({ code: "custom", message: "Inconsistent rollback state" })
  }
  if (site.state !== "running" && (site.pid !== null || site.startTicks !== null)) {
    ctx.addIssue({ code: "custom", message: "Unverified process identity" })
  }
  if ((site.pid === null) !== (site.startTicks === null)) {
    ctx.addIssue({ code: "custom", message: "Incomplete process identity" })
  }
  if (site.state === "running" && site.activeRelease === null) {
    ctx.addIssue({ code: "custom", message: "Running site without owned release" })
  }
})

export type FleetSite = z.infer<typeof fleetSiteSchema>

export function parseFleetSites(value: unknown): FleetSite[] {
  const sites = z.object({ sites: z.array(fleetSiteSchema).max(HOSTING_INSTALLED_LIMIT) }).strict().parse(value).sites
  // Duplicate IDs could render two independent site cards controlling the same host.
  if (new Set(sites.map(site => site.id)).size !== sites.length)
    throw new RangeError("Duplicate static site identity")
  return sites
}

export function parseFleetSite(value: unknown): FleetSite {
  return z.object({ site: fleetSiteSchema }).strict().parse(value).site
}

export function parseFleetLogs(value: unknown): string[] {
  return z.object({
    logs: z.array(z.string().max(200)).max(25),
  }).strict().parse(value).logs
}

export function parseFleetHealth(value: unknown): boolean {
  return z.object({ healthy: z.boolean() }).strict().parse(value).healthy
}

export const fleetReleaseSchema = z.object({
  id: revision,
  createdAt: z.string().datetime(),
  fileCount: z.number().int().min(1).max(100),
  bytes: z.number().int().min(1).max(8 * 1024 * 1024),
  active: z.boolean(),
  rollbackTarget: z.boolean(),
}).strict()

export type FleetRelease = z.infer<typeof fleetReleaseSchema>

export function parseFleetReleases(value: unknown): FleetRelease[] {
  const releases = z.object({ releases: z.array(fleetReleaseSchema).max(16) }).strict().parse(value).releases
  // Duplicate release IDs would create ambiguous restore/prune controls.
  // Reject the whole read rather than rendering multiple actions for one release.
  if (new Set(releases.map(release => release.id)).size !== releases.length ||
      releases.filter(release => release.active).length > 1 ||
      releases.filter(release => release.rollbackTarget).length > 1)
    throw new RangeError("Inconsistent version inventory")
  return releases
}
