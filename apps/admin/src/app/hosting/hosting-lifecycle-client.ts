import { z } from "zod"

export const lifecycleTargets = {
  static: ["/api/v1/sites", "owned-sites", "site"],
  node: ["/api/v1/node-projects", "owned-node-project", "node"],
  python: ["/api/v1/python-projects", "owned-python-project", "python"],
} as const

export type LifecycleKind = keyof typeof lifecycleTargets
const revision = z.string().regex(/^[a-f0-9]{64}$/)
const reviewSchema = z.object({
  id: z.string(), kind: z.enum(["static", "node", "python"]), name: z.string().min(1),
  layout: z.enum(["draft", "provisioned"]), revision,
  scopes: z.array(z.object({
    scope: z.enum(["project", "data", "logs", "archive"]),
    entries: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(),
  }).strict()).min(1).max(3),
  entries: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(),
  state: z.literal("reviewed-retained"),
}).strict()
export type ProjectDeletionReview = z.infer<typeof reviewSchema>
export type LifecycleTarget = { kind: LifecycleKind; id: string; name: string }

export function lifecycleAddress(target: LifecycleTarget, action: string) {
  const [root, intent, prefix] = lifecycleTargets[target.kind]
  if (!new RegExp("^" + prefix + "-[a-f0-9]{32}$").test(target.id))
    throw new Error("Invalid project identity")
  return { url: root + "/" + target.id + "/" + action, intent }
}

export async function reviewProjectDeletion(target: LifecycleTarget, token: string, signal?: AbortSignal) {
  const { url } = lifecycleAddress(target, "deletion-review")
  const response = await fetch(url, {
    credentials: "same-origin", cache: "no-store",
    headers: token ? { "X-PocketHost-Node-Owner": token } : {},
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error("Archive deletion review unavailable. Refresh before continuing.")
  const review = reviewSchema.parse(await response.json())
  if (review.id !== target.id || review.kind !== target.kind || review.name !== target.name ||
      review.scopes[0]?.scope !== "archive" ||
      review.entries !== review.scopes.reduce((sum, scope) => sum + scope.entries, 0) ||
      review.bytes !== review.scopes.reduce((sum, scope) => sum + scope.bytes, 0))
    throw new Error("Deletion review identity changed")
  return review
}

export async function deleteHostingProject(target: LifecycleTarget, review: ProjectDeletionReview, token: string) {
  if (review.id !== target.id || review.kind !== target.kind || review.name !== target.name)
    throw new Error("Deletion approval identity changed")
  const { url, intent } = lifecycleAddress(target, "delete-archive")
  const response = await fetch(url, {
    method: "DELETE", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": intent,
      ...(token ? { "X-PocketHost-Node-Owner": token } : {}) },
    body: JSON.stringify({ approved: true, name: target.name, expectedRevision: revision.parse(review.revision) }),
  })
  if (!response.ok) {
    const reason = response.status === 403 ? "Owner or request authorization refused." :
      response.status === 409 ? "Server refused the reviewed deletion." :
      response.status === 400 ? "Deletion approval rejected." : "Deletion response unsuccessful."
    throw new Error(`${reason} (HTTP ${response.status}) Refresh the catalog before continuing.`)
  }
  const receipt = z.object({ deleted: z.string(), revision }).strict().parse(await response.json())
  if (receipt.deleted !== target.id || receipt.revision !== review.revision)
    throw new Error("Deletion receipt changed")
}

export async function reviewStaticArchive(target: LifecycleTarget, signal: AbortSignal) {
  if (target.kind !== "static") throw new Error("Invalid archive kind")
  const { url } = lifecycleAddress(target, "retirement-revision")
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal })
  if (!response.ok) throw new Error("Archive review unavailable. Refresh before continuing.")
  return z.object({ revision }).strict().parse(await response.json()).revision
}

export async function archiveStaticProject(target: LifecycleTarget, expectedRevision: string) {
  if (target.kind !== "static") throw new Error("Invalid archive kind")
  const { url, intent } = lifecycleAddress(target, "archive")
  const response = await fetch(url, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": intent },
    body: JSON.stringify({ approved: true, expectedRevision: revision.parse(expectedRevision) }),
  })
  if (!response.ok) throw new Error("Archive outcome unconfirmed. Refresh before continuing.")
  const receipt = z.object({ archived: z.string(), revision }).strict().parse(await response.json())
  if (receipt.archived !== target.id || receipt.revision !== expectedRevision)
    throw new Error("Archive receipt changed")
}
