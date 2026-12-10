import { useEffect, useState } from "react"
import { z } from "zod"
import { ProjectLogOutput } from "@/components/project-log-output"
import { RefreshStatus } from "@/components/refresh-status"
import { WorkspaceCard } from "@/components/project-workspace"
import { request, type PythonProject } from "./python-project-client"

const receipt = z.object({ logs: z.object({
  projectId: z.string().regex(/^python-[a-f0-9]{32}$/),
  activeRelease: z.string().regex(/^r-[a-f0-9]{32}$/),
  lines: z.array(z.string().max(240)).max(100),
}) })

export function PythonUnitLogs({ project, token, enabled, refreshVersion }: {
  project: PythonProject; token: string; enabled: boolean; refreshVersion: number
}) {
  const [result, setResult] = useState<{ key: string; project: PythonProject; lines: string[] | null } | null>(null)
  const readable = enabled && project.activeRelease !== null && project.state !== "unknown"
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
      const value = receipt.parse(await request("/" + project.id + "/logs", token)).logs
      if (value.projectId !== project.id || value.activeRelease !== project.activeRelease)
        throw new Error("Python log identity changed.")
      if (current) setResult({ key, project, lines: value.lines })
    }).catch(() => { if (current) setResult({ key, project, lines: null }) })
    return () => { current = false }
  }, [project, token, key, readable])
  return <WorkspaceCard title="Runtime logs" description="Recent owned unit output may include previous releases. Do not log secrets.">
    {project.state === "not-provisioned" ? <p className="text-sm text-muted-foreground">Deploy the application to view runtime logs.</p> :
      project.state === "unknown" || !project.activeRelease ? <p className="text-sm text-muted-foreground">Refresh to verify application state before reading logs.</p> :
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
