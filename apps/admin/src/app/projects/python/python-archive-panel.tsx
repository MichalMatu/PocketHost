import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { useActionConfirmation } from "@/components/action-confirmation"
import { archivePythonProject, type PythonProject, type PythonCatalog } from "./python-project-client"

export function PythonArchivePanel({ project, token, enabled, onBusy, onArchived, refreshVersion }: {
  project: PythonProject; token: string; enabled: boolean; onBusy: (busy: boolean) => void
  onArchived: (catalog: PythonCatalog) => void; refreshVersion: number
}) {
  const [failedAt, setFailedAt] = useState<number | null>(null)
  const flight = useRef(false)
  const unprovisioned = project.state === "not-provisioned" && project.activeRelease === null && project.port === null
  const blocked = !enabled || !unprovisioned || failedAt === refreshVersion
  const confirmation = useActionConfirmation(JSON.stringify([project.id, project.name, project.createdAt, project.state, project.candidateRelease]), !blocked)
  const archive = async () => {
    if (blocked || flight.current) return
    if (!await confirmation.confirm({ title: "Archive Python project",
      description: "Remove " + project.name + " from Hosting? Its files will be retained.",
      confirmLabel: "Archive", destructive: true })) return
    if (flight.current) return
    flight.current = true
    onBusy(true)
    try { onArchived(await archivePythonProject(project, token)) }
    catch { setFailedAt(refreshVersion) }
    finally { flight.current = false; onBusy(false) }
  }
  return <WorkspaceCard title="Danger zone">
    <p className="text-sm text-muted-foreground">Archive a draft or an unprepared source project from Hosting. Files are retained in PocketHost-PythonProjects/.retired.</p>
    {!unprovisioned && <p className="text-sm text-muted-foreground">Archiving a provisioned or unverified runtime is not yet supported.</p>}
    {unprovisioned && project.candidateRelease && <p className="text-sm text-muted-foreground">Only untouched source releases can be archived. Prepared or partial releases require reconciliation.</p>}
    <Button variant="destructive" disabled={blocked} onClick={() => void archive()}>Archive project</Button>
    {failedAt === refreshVersion && <p role="alert" className="text-sm text-destructive">Archive outcome unconfirmed. Refresh the catalog before continuing.</p>}
    {confirmation.dialog}
  </WorkspaceCard>
}
