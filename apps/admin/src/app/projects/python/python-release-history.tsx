import { useEffect, useState } from "react"
import { useReleasePrune } from "../../hosting/release-prune"
import { ReleaseHistoryRow } from "../../hosting/release-history-row"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Button } from "@/components/ui/button"
import { HostingLoading } from "@/components/hosting-loading"
import { WorkspaceCard } from "@/components/project-workspace"
import { shortRelease } from "../node-project-display"
import { readPythonRelease, readPythonReleaseInventory, type PythonProject, type PythonDeploymentRelease } from "./python-project-client"

type Inventory = { key: string; releases: string[] | null }
type Inspection = { key: string; detail: PythonDeploymentRelease | null }

export function PythonReleaseHistory({ project, token, enabled, selectionEnabled, onSelect, onPrune }: {
  project: PythonProject; token: string; enabled: boolean
  selectionEnabled: boolean; onSelect: (release: string) => void
  onPrune: (release: string, revision: string, before: string[]) => void
}) {
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [inspectionAttempt, setInspectionAttempt] = useState(0)
  const [inspection, setInspection] = useState<Inspection | null>(null)
  const readKey = JSON.stringify([project.id, project.candidateRelease, project.activeRelease,
    project.lastGoodRelease, project.previousGoodRelease, token, enabled])
  const releases = enabled && inventory?.key === readKey ? inventory.releases : null
  const inspectKey = JSON.stringify([readKey, selected, inspectionAttempt])
  const detail = enabled && inspection?.key === inspectKey ? inspection.detail : null
  const inspectionFailed = Boolean(selected && releases?.includes(selected) && inspection?.key === inspectKey && !detail)
  useEffect(() => {
    let current = true
    if (enabled) void readPythonReleaseInventory(project, token).then(value => {
      if (current) setInventory({ key: readKey, releases: value })
    }).catch(() => {
      if (current) setInventory({ key: readKey, releases: null })
    })
    return () => { current = false }
  }, [project, token, enabled, readKey])
  const canSelect = selectionEnabled && project.state === "stopped" && Boolean(project.activeRelease) &&
    detail?.preparation === "prepared" && detail.id !== project.activeRelease && detail.id !== project.candidateRelease
  const protectedReleases = [project.candidateRelease, project.activeRelease, project.lastGoodRelease, project.previousGoodRelease]
  const prune = useReleasePrune(project.id, token, JSON.stringify([readKey, project.state, releases]),
    Boolean(enabled && selectionEnabled && releases && ["stopped", "not-provisioned"].includes(project.state)),
    (release, revision) => { if (releases && !protectedReleases.includes(release)) onPrune(release, revision, releases) })
  const confirmation = useActionConfirmation(inspectKey, canSelect && !prune.reading)
  const select = async () => {
    if (!detail || !canSelect || !await confirmation.confirm({
      title: "Select stored release",
      description: "Select " + detail.id + " for " + project.name + "? Confirm reviewed data compatibility. Application data will not be restored; the project stays stopped.",
      confirmLabel: "Select release",
    })) return
    onSelect(detail.id)
  }
  const id = project.id
  useEffect(() => {
    let current = true
    if (enabled && selected && releases?.includes(selected)) void readPythonRelease(id, selected, token).then(value => {
      if (current) setInspection({ key: inspectKey, detail: value })
    }).catch(() => {
      if (current) setInspection({ key: inspectKey, detail: null })
    })
    return () => { current = false }
  }, [id, selected, token, enabled, releases, inspectKey])
  return <WorkspaceCard title="Releases">
    {enabled && inventory?.key !== readKey && <HostingLoading label="Reading release history…" />}
    {enabled && inventory?.key === readKey && releases === null && <p role="alert" className="text-sm text-destructive">Release inventory unavailable. Refresh to inspect.</p>}
    {releases?.length === 0 && <p className="text-sm text-muted-foreground">No releases.</p>}
    {releases && releases.length > 0 && <ul className="divide-y text-sm" aria-label="Source releases">{releases.map(release => <ReleaseHistoryRow key={release} actions={<>
      <Button variant="outline" aria-label={(selected === release && inspectionFailed ? "Retry inspection of " : "Inspect ") + release}
        disabled={!enabled || (selected === release && !inspectionFailed) || prune.reading}
        onClick={() => {
          if (selected === release) setInspectionAttempt(attempt => attempt + 1)
          else setSelected(release)
        }}>{selected === release && inspectionFailed ? "Retry inspection" : "Inspect"}</Button>
      {selectionEnabled && ["stopped", "not-provisioned"].includes(project.state) && !protectedReleases.includes(release) &&
        <Button size="sm" variant="outline" aria-label={"Delete release " + release} disabled={!enabled || prune.reading}
          onClick={() => void prune.review(release)}>Delete</Button>}
      </>
    }>
      <span title={release}>{shortRelease(release)}{release === project.activeRelease ? " · Active" : ""}{release === project.candidateRelease ? " · Candidate" : ""}{release === project.previousGoodRelease ? " · Previous good" : ""}{release === project.lastGoodRelease ? " · Last good" : ""}</span>
    </ReleaseHistoryRow>)}</ul>}
    {selected && releases?.includes(selected) && inspection?.key !== inspectKey && <HostingLoading label="Reading selected release…" />}
    {inspectionFailed && <p role="alert" className="text-sm text-destructive">Selected release unverified.</p>}
    {detail && <div className="space-y-1 rounded-md border p-3">
      <p className="text-sm font-medium break-all">{detail.id}</p>
      <p className="text-sm break-all">{detail.repository} · {detail.commit}</p>
      <p className="text-sm">Preparation: {detail.preparation}</p>
      <p className="text-sm">{detail.profile} · {detail.source.entrypoint}</p>
      {canSelect && <Button disabled={prune.reading} onClick={() => void select()}>Select release</Button>}
    </div>}
    {prune.error && <p role="alert" className="text-sm text-destructive">{prune.error}</p>}
    {prune.dialog}
    {confirmation.dialog}
  </WorkspaceCard>
}
