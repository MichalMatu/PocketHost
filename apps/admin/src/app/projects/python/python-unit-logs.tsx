import { useState } from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { request, type PythonProject } from "./python-project-client"

const receipt = z.object({ logs: z.object({
  projectId: z.string().regex(/^python-[a-f0-9]{32}$/),
  activeRelease: z.string().regex(/^r-[a-f0-9]{32}$/),
  lines: z.array(z.string().max(240)).max(100),
}) })

export function PythonUnitLogs({ project, token, enabled }: {
  project: PythonProject; token: string; enabled: boolean
}) {
  const [lines, setLines] = useState<string[] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const read = async () => {
    if (!enabled || pending) return
    setPending(true)
    setError(false)
    try {
      const result = receipt.parse(await request("/" + project.id + "/logs", token)).logs
      if (result.projectId !== project.id || result.activeRelease !== project.activeRelease)
        throw new Error("Python log identity changed.")
      setLines(result.lines)
    } catch { setError(true) }
    finally { setPending(false) }
  }
  return <section aria-label="Application logs" className="space-y-2 border-t pt-3">
    <h3 className="text-sm font-medium">Application logs</h3>
    <p className="text-sm text-muted-foreground">Recent unit output, including previous releases. Do not log secrets.</p>
    <Button variant="outline" disabled={!enabled || pending} onClick={() => void read()}>Read logs</Button>
    {pending && <p role="status" className="text-sm text-muted-foreground">Reading logs…</p>}
    {error && <p role="alert" className="text-sm text-destructive">Log read could not be verified.</p>}
    {enabled && lines !== null && (lines.length === 0
      ? <p className="text-sm text-muted-foreground">No recent log output.</p>
      : <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{lines.join("\n")}</pre>)}
  </section>
}
