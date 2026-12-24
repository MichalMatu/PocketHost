import { hostingHttpLabel } from "@/app/hosting/hosting-status"
import { useEffect, useState, type ReactNode } from "react"
import { Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { readPythonHealth, type PythonHealth, type PythonProject } from "./python-project-client"

function applicationUrl(health: PythonHealth | null): string | null {
  if (!health?.ready) return null
  const host = window.location.hostname
  if (host === "127.0.0.1" || host === "localhost")
    return health.port === null ? null : "http://" + host + ":" + health.port + "/"
  const parts = host.split(".").map(Number)
  const privateIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) &&
    parts.every(value => Number.isInteger(value) && value >= 0 && value <= 255) &&
    (parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31))
  return privateIp && health.lanPort !== null ? "http://" + host + ":" + health.lanPort + "/" : null
}

export function PythonApplicationAccess({ project, token, enabled, allowOpen, actions }: {
  project: PythonProject; token: string; enabled: boolean; allowOpen: boolean; actions?: ReactNode
}) {
  const [verification, setVerification] = useState(0)
  const [result, setResult] = useState<{ key: string; project: PythonProject; health: PythonHealth | null } | null>(null)
  const key = JSON.stringify([project.id, project.activeRelease, project.port, token, verification])
  const sameObservation = result?.key === key && result.project === project
  const pending = enabled && !sameObservation
  const health = enabled && sameObservation ? result.health : null
  useEffect(() => {
    if (!enabled) return
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      const value = await readPythonHealth(project, token)
      if (current) setResult({ key, project, health: value })
    }).catch(() => { if (current) setResult({ key, project, health: null }) })
    return () => { current = false }
  }, [enabled, key, project, token])
  const url = enabled && !pending ? applicationUrl(health) : null
  const http = hostingHttpLabel(health ? health.ready : enabled && sameObservation ? "check-failed" : null, pending)
  return <section aria-label="Application access" className="space-y-2 border-t pt-3">
    <p className="text-sm" role="status">HTTP readiness: {http}</p>
    {health?.ready && !url && <p className="text-sm text-muted-foreground">Application is ready locally; LAN access is not confirmed.</p>}
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!allowOpen || !url} onClick={() => { if (allowOpen && url) window.open(url, "_blank", "noopener,noreferrer") }}>Open application</Button>
      {actions}
      <Button variant="outline" disabled={!enabled || pending} onClick={() => setVerification(value => value + 1)}>
        <Activity aria-hidden="true" />Verify HTTP
      </Button>
    </div>
  </section>
}
