import { useEffect, useState } from "react"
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

export function PythonApplicationAccess({ project, token, enabled }: {
  project: PythonProject; token: string; enabled: boolean
}) {
  const [result, setResult] = useState<{ key: string; health: PythonHealth | null } | null>(null)
  const key = JSON.stringify([project.id, project.activeRelease, project.port, token])
  const pending = enabled && result?.key !== key
  const health = enabled && result?.key === key ? result.health : null
  useEffect(() => {
    if (!enabled) return
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      const value = await readPythonHealth(project, token)
      if (current) setResult({ key, health: value })
    }).catch(() => { if (current) setResult({ key, health: null }) })
    return () => { current = false }
  }, [enabled, key, project, token])
  const url = enabled && !pending ? applicationUrl(health) : null
  return <section aria-label="Application access" className="space-y-2 border-t pt-3">
    <p className="text-sm" role="status">HTTP readiness: {pending ? "Checking…" : health?.ready ? "Ready" : "Unverified"}</p>
    {enabled && !pending && !health?.ready && <p className="text-sm text-muted-foreground">HTTP readiness unconfirmed. Refresh to check again.</p>}
    {health?.ready && !url && <p className="text-sm text-muted-foreground">Application is ready locally; LAN access is not confirmed.</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={!url} onClick={() => { if (url) window.open(url, "_blank", "noopener,noreferrer") }}>Open application</Button>
    </div>
  </section>
}
