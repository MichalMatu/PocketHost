import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { readPythonRelease, readPythonReleaseInventory, type PythonProject, type PythonDeploymentRelease } from "./python-project-client"

type Inventory = { key: string; releases: string[] | null }
type Inspection = { key: string; detail: PythonDeploymentRelease | null }

export function PythonReleaseHistory({ project, token, enabled }: {
  project: PythonProject; token: string; enabled: boolean
}) {
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [inspection, setInspection] = useState<Inspection | null>(null)
  const readKey = JSON.stringify([project.id, project.candidateRelease, project.activeRelease,
    project.lastGoodRelease, project.previousGoodRelease, token, enabled])
  const releases = enabled && inventory?.key === readKey ? inventory.releases : null
  const inspectKey = JSON.stringify([readKey, selected])
  const detail = enabled && inspection?.key === inspectKey ? inspection.detail : null
  useEffect(() => {
    let current = true
    if (enabled) void readPythonReleaseInventory(project, token).then(value => {
      if (current) setInventory({ key: readKey, releases: value })
    }).catch(() => {
      if (current) setInventory({ key: readKey, releases: null })
    })
    return () => { current = false }
  }, [project, token, enabled, readKey])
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
  return <section aria-label="Release history" className="space-y-2 border-t pt-3">
    <h3 className="text-sm font-medium">Release history</h3>
    {enabled && inventory?.key !== readKey && <p role="status" className="text-sm text-muted-foreground">Reading release history…</p>}
    {enabled && inventory?.key === readKey && releases === null && <p role="alert" className="text-sm text-destructive">Release inventory unavailable. Refresh to inspect.</p>}
    {releases?.length === 0 && <p className="text-sm text-muted-foreground">No releases.</p>}
    {releases?.map(release => <div key={release} className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm break-all">{release}{release === project.activeRelease ? " · Active" : ""}{release === project.candidateRelease ? " · Candidate" : ""}{release === project.previousGoodRelease ? " · Previous good" : ""}{release === project.lastGoodRelease ? " · Last good" : ""}</span>
      <Button variant="outline" aria-label={"Inspect " + release} disabled={!enabled || selected === release} onClick={() => setSelected(release)}>Inspect</Button>
    </div>)}
    {selected && releases?.includes(selected) && inspection?.key !== inspectKey && <p role="status" className="text-sm text-muted-foreground">Reading selected release…</p>}
    {selected && releases?.includes(selected) && inspection?.key === inspectKey && !detail && <p role="alert" className="text-sm text-destructive">Selected release unverified.</p>}
    {detail && <div className="space-y-1 rounded-md border p-3">
      <p className="text-sm font-medium break-all">{detail.id}</p>
      <p className="text-sm break-all">{detail.repository} · {detail.commit}</p>
      <p className="text-sm">Preparation: {detail.preparation}</p>
      <p className="text-sm">{detail.profile} · {detail.source.entrypoint}</p>
    </div>}
  </section>
}
