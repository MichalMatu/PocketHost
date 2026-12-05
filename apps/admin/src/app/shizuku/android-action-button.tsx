import * as React from "react"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"

export type AndroidAction = "launch" | "force-stop" | "enable" | "disable" | "uninstall" |
  "grant" | "revoke" | "process-stop" | "service-start" | "service-stop" | "brightness" | "timeout"

type ActionResponse = {
  success?: boolean
  action?: string
  mode?: string
  output?: string
  error?: string
  detail?: string
  durationMs?: number
}
async function runAndroidAction(action: AndroidAction, target: string, value: string): Promise<ActionResponse> {
  const response = await fetch("/api/v1/shizuku/action/run", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, target, value }),
    signal: AbortSignal.timeout(25000),
  })
  const body: unknown = await response.json()
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Malformed Android action result")
  const result = body as ActionResponse
  if (!response.ok) throw new Error(result.detail || result.error || "Android action failed")
  if (result.success !== true || result.action !== action || !["adb", "root"].includes(result.mode ?? "")) {
    throw new Error("Android did not confirm this operation")
  }
  return result
}

const confirmationActions = new Set<AndroidAction>([
  "force-stop", "enable", "disable", "uninstall", "grant", "revoke",
  "process-stop", "service-start", "service-stop",
])

function confirmationOptions(action: AndroidAction, target: string, value: string) {
  const label: Record<string, string> = {
    "force-stop": "Force stop application",
    "enable": "Enable application",
    "disable": "Disable application",
    "uninstall": "Uninstall application for Android user 0",
    "grant": "Grant permission",
    "revoke": "Revoke permission",
    "process-stop": "Send TERM to process",
    "service-start": "Start Android service",
    "service-stop": "Stop Android service",
  }
  const subject = target || "(no target)"
  const permission = value ? "\nPermission: " + value : ""
  return {
    title: label[action],
    description: "Target: " + subject + permission +
      "\n\nThis may interrupt apps or system functions. Android may refuse the request. Continue?",
    confirmLabel: label[action],
    destructive: action === "uninstall" || action === "force-stop" || action === "process-stop",
  }
}

export function AndroidActionButton({ action, target = "", value = "", children, onSuccess, disabled = false }: {
  action: AndroidAction
  target?: string
  value?: string
  children: React.ReactNode
  onSuccess?: () => void
  disabled?: boolean
}) {
  const [busy, setBusy] = React.useState(false)
  const [feedback, setFeedback] = React.useState<{ ok: boolean; text: string } | null>(null)
  const confirmation = useActionConfirmation(JSON.stringify([action, target, value]), !busy && !disabled)
  async function run() {
    if (busy || disabled) return
    if (confirmationActions.has(action) && !await confirmation.confirm(confirmationOptions(action, target, value))) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await runAndroidAction(action, target, value)
      setFeedback({
        ok: true, text: (result.mode ?? "Android").toUpperCase() + ": " +
          (result.output?.trim().slice(0, 180) || "Completed") +
          (typeof result.durationMs === "number" ? " · " + result.durationMs + " ms" : ""),
      })
      onSuccess?.()
    } catch (failure) {
      setFeedback({ ok: false, text: failure instanceof Error ? failure.message : "Android operation failed" })
    } finally {
      setBusy(false)
    }
  }
  return <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
    <Button type="button" variant="outline" onClick={() => { void run() }} disabled={busy || disabled}>
      {busy ? "Running…" : children}
    </Button>
    {feedback && <span role={feedback.ok ? "status" : "alert"}
      className={feedback.ok ? "text-muted-foreground text-xs break-all" : "text-destructive text-xs break-all"}>
      {feedback.text}
    </span>}
    {confirmation.dialog}
  </span>
}
