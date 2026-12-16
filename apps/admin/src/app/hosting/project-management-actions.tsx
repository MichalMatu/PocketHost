import { useLayoutEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { formatBytes } from "@/lib/format-memory"

export type DeletionReview = { name: string; bytes: number }

export function ProjectManagementActions<T extends DeletionReview>({
  name, archiveTitle, scope, enabled, reviewDeletion, reviewArchive, onArchive, onDelete, standalone = true, disabledReason = "Stop and verify the project before continuing.",
}: {
  name: string; archiveTitle: string; scope: string; enabled: boolean
  reviewDeletion: (signal: AbortSignal) => Promise<T>
  reviewArchive?: (signal: AbortSignal) => Promise<string>
  onArchive: (revision?: string) => void | Promise<void>; onDelete: (review: T) => void | Promise<void>
  standalone?: boolean
  disabledReason?: string | null
}) {
  const confirmation = useActionConfirmation(scope, enabled)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<{ scope: string; message: string } | null>(null)
  const admission = useRef<AbortController | null>(null)
  const flight = useRef(false)
  useLayoutEffect(() => {
    const controller = new AbortController()
    admission.current = enabled ? controller : null
    return () => { controller.abort(); admission.current = null }
  }, [scope, enabled])

  const run = async (operation: "archive" | "delete") => {
    const current = admission.current
    if (!current || flight.current) return
    flight.current = true
    setWorking(true)
    setError(null)
    try {
      if (operation === "archive") {
        const revision = reviewArchive ? await reviewArchive(current.signal) : undefined
        if (current.signal.aborted) return
        if (await confirmation.confirm({ title: archiveTitle,
          description: "Archive " + name + "? Source, data and logs are retained.",
          confirmLabel: "Archive", destructive: true }) && !current.signal.aborted)
          await onArchive(revision)
        return
      }
      const review = await reviewDeletion(current.signal)
      if (current.signal.aborted) return
      if (review.name !== name) throw new Error("Deletion review identity changed")
      if (await confirmation.confirm({
        title: "Delete project permanently",
        description: "Delete " + name + " and its project files, versions, data and logs (" +
          formatBytes(review.bytes) + ")? Independent backups are retained.",
        confirmLabel: "Delete permanently", expectedText: name, destructive: true,
      }) && !current.signal.aborted) await onDelete(review)
    } catch (cause) {
      if (!current.signal.aborted) setError({ scope,
        message: cause instanceof Error ? cause.message : "Project operation unconfirmed. Refresh before continuing." })
    } finally { flight.current = false; setWorking(false) }
  }
  return <section className={standalone ? "space-y-2" : "space-y-2 rounded-md border p-3"} aria-label="Project management">
    <div className="flex flex-wrap gap-2" aria-busy={working}>
      <Button variant="outline" disabled={!enabled || working} onClick={() => void run("archive")}>Archive project</Button>
      <Button variant="destructive" disabled={!enabled || working} onClick={() => void run("delete")}>Delete permanently</Button>
    </div>
    {!enabled && disabledReason && <p className="text-sm text-muted-foreground">{disabledReason}</p>}
    {error?.scope === scope && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {confirmation.dialog}
  </section>
}
