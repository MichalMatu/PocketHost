import { useState } from "react"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"

type Props = {
  projectId: string; ownerAuthorized: boolean; busy: boolean
  report: { data: { categories: Record<string, { directoryCount: number }> }; recovery: { runtimeState: string; requirements: { runtimeStopped: boolean } } }
  getJson: (url: string, method?: "POST", body?: unknown) => Promise<Record<string, unknown>>
  action: (fn: () => Promise<void>) => void
  onVerified: () => Promise<void>
  onMessage?: (message: string) => void
}

/** Explicit one-shot preparation; never replaces existing application data. */
export function NodeDataProvision({ projectId, ownerAuthorized, busy, report, getJson, action, onVerified, onMessage }: Props) {
  const [submitted, setSubmitted] = useState(false)
  const missing = Object.values(report.data.categories).some(item => item.directoryCount === 0)
  const offline = report.recovery.runtimeState === "not-provisioned" || report.recovery.requirements.runtimeStopped
  const allowed = missing && offline && ownerAuthorized && !busy && !submitted
  const confirmation = useActionConfirmation(projectId, allowed)
  if (!missing) return null
  return <>
    <Button variant="outline" disabled={!allowed} onClick={async () => {
      if (!allowed || !await confirmation.confirm({
        title: "Prepare private data storage",
        description: "Create missing uploads, db and state directories for this application. Existing files are retained. The application is not started.",
        confirmLabel: "Prepare storage",
      })) return
      setSubmitted(true)
      action(async () => {
        try {
          const result = await getJson("/api/v1/node-projects/" + projectId + "/data-scope", "POST", { approved: true })
          const data = result.data as { projectId?: string; state?: string; categories?: Record<string, { directoryCount?: number }> } | undefined
          if (data?.projectId !== projectId || data.state !== "owned-private" ||
              !["uploads", "db", "state"].every(name => Number.isSafeInteger(data.categories?.[name]?.directoryCount) && Number(data.categories?.[name]?.directoryCount) > 0))
            throw new Error("Data preparation not confirmed")
          await onVerified()
          onMessage?.("Storage preparation returned successfully. Check the refreshed storage inspection.")
        } catch {
          throw new Error("Storage preparation not confirmed. Inspect data storage before retrying.")
        }
      })
    }}>Prepare private storage</Button>
    <p className="text-xs text-muted-foreground">Prepare while the application is offline. Application code must explicitly use these persistent directories.</p>
    {confirmation.dialog}
  </>
}
