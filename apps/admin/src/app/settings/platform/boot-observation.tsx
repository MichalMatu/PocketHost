import * as React from "react"
import { RefreshStatus } from "@/components/refresh-status"
import { ContentLoading } from "@/components/content-loading"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type BootObservation = {
  state: "scripts-present" | "no-scripts" | "unverified"
  scriptCount: number | null
  ownerExecutableCount: number | null
  androidPermission: "not-verified"
  rebootReadback: "not-verified"
  checkedAt: string
}

export function TermuxBootObservation({ refreshToken }: { refreshToken: number }) {
  const [boot, setBoot] = React.useState<BootObservation | null>(null)
  const [error, setError] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const activeRequest = React.useRef<AbortController | null>(null)
  const refresh = React.useCallback(async () => {
    // A slower previous read must never overwrite a newer boot observation.
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setError(false)
    try {
      const response = await fetch("/api/v1/termux-admin?mode=service-boot", {
        credentials: "same-origin", cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      })
      if (!response.ok) throw new Error("Boot diagnostics unavailable")
      const value = await response.json() as BootObservation
      if (!value || !["scripts-present", "no-scripts", "unverified"].includes(value.state) ||
          (value.state === "unverified"
            ? value.scriptCount !== null || value.ownerExecutableCount !== null
            : !Number.isSafeInteger(value.scriptCount) || value.scriptCount! < 0 ||
              value.scriptCount! > 32 ||
              !Number.isSafeInteger(value.ownerExecutableCount) ||
              value.ownerExecutableCount! < 0 ||
              value.ownerExecutableCount! > value.scriptCount! ||
              (value.state === "no-scripts"
                ? value.scriptCount !== 0 || value.ownerExecutableCount !== 0
                : value.scriptCount === 0)) ||
          value.androidPermission !== "not-verified" ||
          value.rebootReadback !== "not-verified" ||
          !Number.isFinite(Date.parse(value.checkedAt)))
        throw new Error("Invalid boot diagnostics")
      if (!controller.signal.aborted) setBoot(value)
    } catch {
      if (!controller.signal.aborted) { setBoot(null); setError(true) }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null
        setLoading(false)
      }
    }
  }, [])
  React.useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => { if (!cancelled) void refresh() })
    return () => {
      cancelled = true
      activeRequest.current?.abort()
      activeRequest.current = null
    }
  }, [refresh, refreshToken])
  return <Card role="region" aria-label="Termux Boot observation">
    <CardHeader>
      <CardTitle><h2>Termux:Boot</h2></CardTitle>
      <CardDescription>Android startup · read-only</CardDescription>
    </CardHeader>
    <CardContent className="space-y-2">
    <RefreshStatus pageRead pending={loading} error={error} className="text-xs">
      {error ? "Boot configuration unavailable. No startup capability is assumed." :
        boot ? `Last observed: ${new Date(boot.checkedAt).toLocaleString()} · read-only` : "Reading local boot configuration…"}
    </RefreshStatus>
    {!boot && loading && <ContentLoading rows={2} />}
    {boot && <div className="space-y-1 text-xs text-muted-foreground">
      <p>{boot.state === "scripts-present"
        ? boot.scriptCount + " local boot script(s) detected. Commands and ownership unverified."
        : boot.state === "no-scripts"
          ? "No local Termux:Boot scripts detected."
          : "Boot configuration cannot be safely inspected."}</p>
      {boot.state !== "unverified" && <p>
        Owner-executable bit set: {boot.ownerExecutableCount}/{boot.scriptCount} local script(s).
        {boot.scriptCount! > boot.ownerExecutableCount! &&
          " Some scripts lack the owner's execute permission."}
        {" Mode bits do not prove that Android will execute these scripts on boot."}
      </p>}
      <p>Android boot permission and reboot behavior: unverified.</p>
      <p>Runit autostart does not prove Android startup.</p>
    </div>}
      <p className="text-xs text-muted-foreground">
        No scripts are executed.
      </p>
    </CardContent>
  </Card>
}

