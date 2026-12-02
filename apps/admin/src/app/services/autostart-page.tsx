import * as React from "react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type BootObservation = {
  state: "scripts-present" | "no-scripts" | "unverified"
  scriptCount: number | null
  ownerExecutableCount: number | null
  androidPermission: "not-verified"
  rebootReadback: "not-verified"
  checkedAt: string
}

function TermuxBootObservation({ refreshToken }: { refreshToken: number }) {
  const [boot, setBoot] = React.useState<BootObservation | null>(null)
  const [error, setError] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const activeRequest = React.useRef<AbortController | null>(null)
  const refresh = React.useCallback(async () => {
    // A slower previous read must never overwrite a newer boot observation.
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setError(false)
    setBoot(null)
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
      if (!controller.signal.aborted) setError(true)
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
      <CardTitle><h2>Termux:Boot · startup chain</h2></CardTitle>
      <CardDescription>Manual observation · no startup scheduler</CardDescription>
    </CardHeader>
    <CardContent className="space-y-2">
    {loading && <p role="status" className="text-xs">Reading local boot configuration…</p>}
    {error && <p role="alert" className="text-xs">
      Boot configuration unavailable. No startup capability is assumed.
    </p>}
    {boot && <div className="space-y-1 text-xs text-muted-foreground" role="status">
      <p>{boot.state === "scripts-present"
        ? boot.scriptCount + " local boot script(s) detected. Their commands and ownership are not verified."
        : boot.state === "no-scripts"
          ? "No local Termux:Boot scripts detected."
          : "Boot configuration cannot be safely inspected."}</p>
      {boot.state !== "unverified" && <p>
        Owner-executable bit set: {boot.ownerExecutableCount}/{boot.scriptCount} local script(s).
        {boot.scriptCount! > boot.ownerExecutableCount! &&
          " Some scripts lack the owner's execute permission."}
        {" Mode bits do not prove that Android will execute these scripts on boot."}
      </p>}
      <p>Android Termux:Boot installation/permission: unverified. Startup after a phone reboot: unverified.</p>
      <p>Runit autostart is managed in Runit services; it does not establish Android startup.</p>
      <p>Last observed: {new Date(boot.checkedAt).toLocaleString()} · read-only</p>
    </div>}
      <p className="text-xs text-muted-foreground">
        No Android restart, startup script execution or external-service changes are performed.
      </p>
    </CardContent>
  </Card>
}

export default function ServiceAutostartPage() {
  const [refreshToken, setRefreshToken] = React.useState(0)
  return (
    <StandardPageLayout title="Android boot diagnostics"
      onRefresh={() => setRefreshToken(value => value + 1)}>
      <TermuxBootObservation refreshToken={refreshToken} />

    </StandardPageLayout>
  )
}
