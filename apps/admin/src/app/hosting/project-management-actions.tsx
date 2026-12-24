import { useId, useLayoutEffect, useRef, useState } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"

export function archiveBlockedHint(state: "running" | "stopped" | "not-provisioned" | "unknown" | null, canVerifyStop = false) {
  if (state === "running") return "Stop the project before archiving."
  if (state === "unknown" && canVerifyStop) return "Use Stop and verify before archiving."
  return "Refresh to verify the project state before archiving."
}

export function ProjectManagementActions({
  name, archiveTitle, scope, enabled, reviewArchive, onArchive, standalone = true, disabledReason = "Stop and verify the project before continuing.",
}: {
  name: string; archiveTitle: string; scope: string; enabled: boolean
  reviewArchive?: (signal: AbortSignal) => Promise<string>
  onArchive: (revision?: string) => void | Promise<void>
  standalone?: boolean
  disabledReason?: string | null
}) {
  const hintId = useId()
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

  const run = async () => {
    const current = admission.current
    if (!current || flight.current) return
    flight.current = true
    setWorking(true)
    setError(null)
    try {
      const revision = reviewArchive ? await reviewArchive(current.signal) : undefined
      if (current.signal.aborted) return
      if (await confirmation.confirm({ title: archiveTitle,
        description: "Archive " + name + "? Source, data and logs are retained.",
        confirmLabel: "Archive", destructive: true }) && !current.signal.aborted)
        await onArchive(revision)
    } catch (cause) {
      if (!current.signal.aborted) setError({ scope,
        message: cause instanceof Error ? cause.message : "Project operation unconfirmed. Refresh before continuing." })
    } finally { flight.current = false; setWorking(false) }
  }
  return <section className={standalone ? "space-y-2" : "space-y-2 rounded-md border p-3"} aria-label="Project management">
    <div className="flex flex-wrap gap-2" aria-busy={working}>
      <Button variant="outline" disabled={!enabled || working} aria-describedby={!enabled && disabledReason ? hintId : undefined}
        onClick={() => void run()}>Archive project</Button>
    </div>
    {!enabled && disabledReason && <p id={hintId} className="text-sm text-muted-foreground">{disabledReason}</p>}
    <p className="text-sm text-muted-foreground">
      Restore or permanently delete archived projects in <a className={buttonVariants({ variant: "link", className: "min-h-10 px-2" })} href="/archives">Archives</a>.
    </p>
    {error?.scope === scope && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {confirmation.dialog}
  </section>
}
