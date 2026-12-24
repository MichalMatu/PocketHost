import { useEffect, useState } from "react"
import { ProjectLogOutput } from "@/components/project-log-output"
import { RefreshStatus } from "@/components/refresh-status"
import { WorkspaceCard } from "@/components/project-workspace"
import { pythonLogBlockReason, readPythonLogs, type PythonProject } from "./python-project-client"

export function PythonUnitLogs({ project, token, enabled, refreshVersion }: {
  project: PythonProject; token: string; enabled: boolean; refreshVersion: number
}) {
  const [result, setResult] = useState<{ key: string; project: PythonProject; lines: string[] | null } | null>(null)
  const blocked = pythonLogBlockReason(project)
  const readable = enabled && blocked === null
  const key = JSON.stringify([project.id, project.activeRelease, token, refreshVersion, readable])
  const observed = readable && result?.key === key && result.project === project ? result : null
  const pending = readable && !observed
  const error = observed !== null && observed.lines === null
  const lines = observed?.lines ?? []
  useEffect(() => {
    if (!readable) return
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      const lines = await readPythonLogs(project, token)
      if (current) setResult({ key, project, lines })
    }).catch(() => { if (current) setResult({ key, project, lines: null }) })
    return () => { current = false }
  }, [project, token, key, readable])
  return <WorkspaceCard title="Runtime logs" description="Recent owned unit output may include previous releases. Do not log secrets.">
    {blocked ? <p className="text-sm text-muted-foreground">{blocked}</p> :
      <>
        <RefreshStatus pageRead pending={pending} error={error} className={!error && lines.length > 0 ? "sr-only" : undefined}>
          {!readable ? "Logs unavailable while access or runtime state is being verified." :
            error ? "Log read could not be verified. Refresh to try again." :
            pending ? "Reading logs…" : lines.length === 0 ? "No owned Python runtime log lines in this snapshot." : "Project log output."}
        </RefreshStatus>
        {readable && !error && lines.length > 0 && <ProjectLogOutput label="Python runit logs">{lines.join("\n")}</ProjectLogOutput>}
      </>}
  </WorkspaceCard>
}
