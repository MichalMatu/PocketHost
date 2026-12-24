import { z } from "zod"

export const capabilityIds = [
  "nodejs", "python", "php", "php-fpm", "postgresql", "redis", "nginx",
  "cloudflared", "syncthing", "proot-distro", "restic", "ttyd", "cloudcmd", "termux-api",
] as const

const packageName = z.string().regex(/^[a-z0-9][a-z0-9+.-]{0,80}(?::[a-z0-9-]{1,24})?$/)
const capabilitySchema = z.object({
  id: z.enum(capabilityIds),
  packageCandidate: z.string().nullable(),
  purpose: z.enum(["hosting", "database", "network", "files", "linux", "backup", "terminal", "android"]),
  state: z.enum(["detected", "not-detected", "unavailable"]),
  readiness: z.enum(["unknown", "not-applicable", "not-configured", "stopped", "running", "configured", "healthy", "not-ready", "mixed"]),
  packageCandidates: z.array(packageName).max(2),
  packageState: z.enum(["installed", "not-recorded", "unknown", "not-applicable"]),
  installedPackages: z.array(z.object({
    name: packageName,
    version: z.string().regex(/^[a-zA-Z0-9.+:~_-]{1,96}$/),
  }).strict()).max(700),
}).strict()

const reportSchema = z.object({
  version: z.literal(1),
  mode: z.literal("read-only"),
  evidence: z.literal("file-presence-dpkg-and-readiness"),
  packageEvidence: z.enum(["available", "unavailable"]),
  capabilities: z.array(capabilitySchema).length(capabilityIds.length),
}).strict()

export type CapabilityReport = z.infer<typeof reportSchema>

export function parseCapabilityReport(input: unknown): CapabilityReport {
  const report = reportSchema.parse(input)
  if (new Set(report.capabilities.map(item => item.id)).size !== capabilityIds.length)
    throw new Error("Duplicate capability")
  for (const item of report.capabilities) {
    const candidates = item.id === "nodejs" ? ["nodejs", "nodejs-lts"] :
      item.id === "cloudcmd" ? [] : [item.id]
    const expectedState = !candidates.length ? "not-applicable" :
      report.packageEvidence === "unavailable" ? "unknown" :
        item.installedPackages.length ? "installed" : "not-recorded"
    if (item.packageCandidate !== (candidates[0] ?? null) ||
      item.packageCandidates.join(",") !== candidates.join(",") ||
      item.packageState !== expectedState ||
      (expectedState !== "installed" && item.installedPackages.length !== 0) ||
      item.installedPackages.some(pkg => !candidates.includes(pkg.name.split(":")[0])) ||
      new Set(item.installedPackages.map(pkg => pkg.name)).size !== item.installedPackages.length)
      throw new Error("Inconsistent package evidence")
  }
  return report
}
