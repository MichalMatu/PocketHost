import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Badge } from "@/components/ui/badge"

const api = "/api/v1/termux-admin"
type Status = { running: boolean; url: string | null }

function parseStatus(value: unknown): Status {
  if (!value || typeof value !== "object" || !("terminal" in value)) {
    throw new Error("Invalid terminal status")
  }
  const terminal = value.terminal
  if (!terminal || typeof terminal !== "object" || !("running" in terminal) ||
    !("url" in terminal) || typeof terminal.running !== "boolean" ||
    (terminal.url !== null && (!terminal.running || terminal.url !== "/terminal/"))) {
    throw new Error("Invalid terminal status")
  }
  return terminal as Status
}

async function read(): Promise<Status> {
  const response = await fetch(api + "?mode=terminal-status", {
    credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error("Terminal status unavailable")
  return parseStatus(await response.json() as unknown)
}

async function command(name: "start" | "stop"): Promise<Status> {
  const response = await fetch(api, {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
    body: JSON.stringify({ action: "terminal", name }),
  })
  if (!response.ok) throw new Error("Terminal command failed")
  return parseStatus(await response.json() as unknown)
}

export function TermuxTerminalPanel({
  detected, detectionError = false, refreshToken = 0,
}: { detected?: boolean; detectionError?: boolean; refreshToken?: number }) {
  const [status, setStatus] = React.useState<Status | null>(null)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const registerRead = usePageReadRegistration()
  // An attested running session remains evidence ttyd exists even when the
  // independent package-detection probe is stale or unavailable.
  const [observedRunning, setObservedRunning] = React.useState(false)
  React.useEffect(() => {
    let mounted = true
    const finish = registerRead?.()
    void read().then(result => {
      if (mounted) {
        setStatus(result)
        if (result.running) setObservedRunning(true)
        setError("")
      }
    }).catch(() => {
      if (mounted) { setStatus(null); setError("Terminal status unavailable. Refresh to check the session.") }
    })
      .finally(() => finish?.())
    return () => { mounted = false; finish?.() }
  }, [refreshToken, registerRead])

  const confirmation = useActionConfirmation(
    JSON.stringify([refreshToken, detected, status]), !busy && !error && Boolean(status),
  )
  const run = async (name: "start" | "stop") => {
    if (busy || !!error || !status || (name === "start" && (detected !== true || status.running)) ||
      (name === "stop" && !status.running)) return
    const label = name === "start" ? "Start terminal" : "Stop terminal"
    if (!await confirmation.confirm({
      title: label,
      description: name === "start"
        ? "Open an interactive Termux shell for this trusted LAN session? Commands have your Termux user's permissions."
        : "End this PocketHost-owned ttyd session?",
      confirmLabel: label,
    })) return
    setBusy(true); setError("")
    try {
      const next = await command(name)
      setStatus(next)
      if (next.running) setObservedRunning(true)
    } catch {
      setStatus(null)
      setError("Terminal result unconfirmed. Refresh to verify the session before retrying.")
    } finally {
      setBusy(false)
    }
  }

  const running = status?.running === true
  const ready = running && status?.url === "/terminal/"
  return <Card>
    <CardHeader>
      <CardTitle><h2>Interactive Termux terminal</h2></CardTitle>
      <CardAction><Badge variant="outline">{error ? "Status unverified" :
        detected === false && !running && !observedRunning ? "ttyd not installed" :
        status ? ready ? "Terminal running" : running ? "Terminal unavailable" : "Stopped" : "Checking status"}</Badge></CardAction>
    </CardHeader>
    <CardContent className="space-y-4">
    {!running && detected !== false && <p className="text-xs text-muted-foreground">
      Private LAN only. Shell commands have your Termux user's permissions. One browser client at a time.
    </p>}
    {detectionError && <p role="alert" className="text-sm text-destructive">
      Terminal availability could not be checked. Refresh to retry.
    </p>}
    {detected === false && !detectionError && !observedRunning && status?.running === false && <div role="status" className="space-y-2 rounded-md border p-4 text-sm">
      <p><strong>Terminal unavailable:</strong> <code>ttyd</code> is not installed in Termux.</p>
      <p>
        Open <Link to="/packages" className="font-medium underline underline-offset-2">Packages & Software</Link>,
        select Available, search for <code>ttyd</code>, then Preview install and Confirm.
        Return here and use Refresh. Companion and Shizuku are not required.
      </p>
    </div>}
    <div className="flex flex-wrap gap-2">
      {running
        ? <Button variant="outline" disabled={busy || !!error} onClick={() => void run("stop")}>
          Stop terminal
        </Button>
        : detected !== false && <Button disabled={busy || !!error || !status || detected !== true} onClick={() => void run("start")}>
          Start terminal
        </Button>}
    </div>
    {!status && !error && !detectionError && <ContentLoading label="Checking terminal status" />}
    {ready ? <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        The terminal appears automatically while ttyd is running. Leaving this page can disconnect the single-client session.
      </p>
      <iframe title="PocketHost interactive Termux shell" src="/terminal/" loading="eager"
        className="h-[520px] w-full rounded-md border bg-black"
        referrerPolicy="same-origin"
      />
    </div> : status && (running || detected !== false) && <p className="rounded-md border p-4 text-sm text-muted-foreground">
      {running ? "Terminal listener unavailable. Refresh or stop the session." : "Terminal stopped. Start a session to open the shell here."}
    </p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {confirmation.dialog}
    </CardContent>
  </Card>
}
