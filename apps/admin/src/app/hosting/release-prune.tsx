import { useRef, useState } from "react"
import { z } from "zod"
import { useActionConfirmation } from "@/components/action-confirmation"
import { formatBytes } from "@/lib/format-memory"

const revisionSchema = z.string().regex(/^[a-f0-9]{64}$/)
const releaseSchema = z.string().regex(/^r-[a-f0-9]{32}$/)
const reviewSchema = z.object({
  release: releaseSchema, revision: revisionSchema,
  entries: z.number().int().positive(), bytes: z.number().int().nonnegative(),
})

function route(id: string, release: string) {
  const match = /^(node|python)-[a-f0-9]{32}$/.exec(id)
  if (!match) throw new Error("Invalid project.")
  const kind = match[1]
  return { kind, url: "/api/v1/" + kind + "-projects/" + id + "/releases/" + releaseSchema.parse(release) + "/prune" }
}

async function request(id: string, release: string, token: string, revision?: string) {
  const { kind, url } = route(id, release)
  const result = await fetch(url, {
    credentials: "same-origin", cache: "no-store",
    headers: {
      ...(token ? { "X-PocketHost-Node-Owner": token } : {}),
      ...(revision === undefined ? {} : {
        "Content-Type": "application/json", "X-PocketHost-Intent": "owned-" + kind + "-project",
      }),
    },
    ...(revision === undefined ? { signal: AbortSignal.timeout(30_000) } : {
      method: "DELETE", body: JSON.stringify({ approved: true, expectedRevision: revisionSchema.parse(revision) }),
    }),
  })
  if (!result.ok) throw new Error("Release removal refused. Review stopped state and protected versions.")
  return result.json() as Promise<unknown>
}

export async function deleteRelease(id: string, release: string, token: string, revision: string) {
  const result = z.object({ deleted: releaseSchema, revision: revisionSchema })
    .parse(await request(id, release, token, revision))
  if (result.deleted !== release || result.revision !== revision) throw new Error("Release removal unconfirmed.")
}

export function verifyPrunedInventory(before: string[], after: string[], removed: string) {
  if (!before.includes(removed) ||
      JSON.stringify(before.filter(id => id !== removed).sort()) !== JSON.stringify([...after].sort()))
    throw new Error("Release inventory changed. Refresh before retrying.")
}

/** Review first, then ask for one native confirmation scoped to the current
 * project, owner and inventory. The caller serializes the actual write. */
export function useReleasePrune(id: string, token: string, scope: string, enabled: boolean,
  onPrune: (release: string, revision: string) => void) {
  const confirmation = useActionConfirmation(scope, enabled)
  const flight = useRef(false)
  const [reading, setReading] = useState(false)
  const [failure, setFailure] = useState<{ scope: string; message: string } | null>(null)
  const review = async (release: string) => {
    if (!enabled || flight.current) return
    flight.current = true
    setReading(true)
    setFailure(null)
    try {
      const result = reviewSchema.parse(await request(id, release, token))
      if (result.release !== release) throw new Error("Release review changed.")
      if (await confirmation.confirm({
        title: "Delete archived release",
        description: "Permanently remove " + release + " and its prepared files (" + formatBytes(result.bytes) + " of file data)? Application data and independent backups are retained.",
        confirmLabel: "Delete release",
        destructive: true,
      })) onPrune(release, result.revision)
    } catch (error) {
      setFailure({ scope, message: error instanceof Error ? error.message : "Release review unavailable." })
    } finally {
      flight.current = false
      setReading(false)
    }
  }
  return { review, reading, error: failure?.scope === scope ? failure.message : null, dialog: confirmation.dialog }
}
