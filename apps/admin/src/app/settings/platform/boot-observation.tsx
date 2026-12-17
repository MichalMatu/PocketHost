import * as React from "react"
import { RefreshStatus } from "@/components/refresh-status"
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
    <RefreshStatus pageRead pending={loading} className="text-xs">
      {error ? "Boot configuration unavailable." :
        boot ? `Last observed: ${new Date(boot.checkedAt).toLocaleString()}` : "Reading local boot configuration…"}
    </RefreshStatus>
    {boot && <p className="text-sm font-medium">
      {boot.state === "no-scripts" ? "No local boot scripts detected." :
        boot.state === "scripts-present" ? "Local boot scripts detected." : "Local boot scripts could not be verified."}
    </p>}
    <p className="text-xs text-muted-foreground">Automatic start after reboot has not been verified.</p>
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>Local scripts: {boot?.scriptCount ?? "—"}</p>
      <p>Owner-executable scripts: {boot?.ownerExecutableCount ?? "—"}{boot?.scriptCount != null && " / " + boot.scriptCount}</p>
      <p>Android boot permission and script ownership have not been verified.</p>
    </div>
    </CardContent>
  </Card>
}

