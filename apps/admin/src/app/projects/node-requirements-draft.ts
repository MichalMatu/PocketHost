import { planNodeDependencies } from "../../../../../src/shared/node-dependency-plan.ts"

export const requirementFields = ["dependencies", "devDependencies", "optionalDependencies"] as const
export type RequirementField = typeof requirementFields[number]
export const requirementLabels: Record<RequirementField, string> = {
  dependencies: "Production", devDependencies: "Development", optionalDependencies: "Optional",
}
function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid Node manifest object")
  return input as Record<string, unknown>
}
export function readRequirements(manifest: string, lockfile: string) {
  const pkg = object(JSON.parse(manifest))
  let packages: Record<string, unknown> = {}
  let compatible = false
  try {
    const lock = object(JSON.parse(lockfile))
    packages = object(lock.packages)
    planNodeDependencies(pkg, lock)
    compatible = true
  } catch { /* The draft may be incomplete while requirements are edited. */ }
  const rows = requirementFields.flatMap(field => {
    const entries = pkg[field] === undefined ? {} : object(pkg[field])
    return Object.entries(entries).sort(([a], [b]) => a.localeCompare(b)).map(([name, range]) => {
      if (typeof range !== "string") throw new Error("Invalid requirement declaration")
      const entry = packages["node_modules/" + name]
      const locked = entry && typeof entry === "object" && "version" in entry && typeof entry.version === "string"
        ? entry.version : null
      return { field, name, range, locked }
    })
  })
  return { pkg, rows, compatible }
}
export function editRequirement(manifest: string, field: RequirementField, name: string, range: string | null) {
  if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(name) || name.length > 214 ||
      (range !== null && range.length > 256)) throw new Error("Invalid npm requirement")
  const pkg = object(JSON.parse(manifest))
  const entries = Object.entries(pkg[field] === undefined ? {} : object(pkg[field]))
    .filter(([key]) => key !== name)
  if (range !== null) entries.push([name, range])
  if (entries.length) pkg[field] = Object.fromEntries(entries)
  else delete pkg[field]
  return JSON.stringify(pkg, null, 2)
}
export function verifiedResolvedLock(manifest: string, value: unknown): string {
  const lock = object(value)
  const plan = planNodeDependencies(JSON.parse(manifest), lock)
  if (plan.lockReview.missingDirectEntries.length || plan.lockReview.unreviewedSources.length)
    throw new Error("Resolved lock has unsupported or missing entries")
  const compact = JSON.stringify(lock)
  if (new TextEncoder().encode(compact).length > 140000)
    throw new Error("Resolved lock exceeds limit")
  return compact
}
