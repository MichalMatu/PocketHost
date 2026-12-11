import type { ReactNode } from "react"
import { Play, Square, RotateCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import type { RuntimeState } from "./node-project-client"

type Operation = "start" | "stop" | "restart"

export function NodeLifecycleActions({ runtime, approved, onApprove, disabled, onAction, compact = false, projectName, projectId, leading, children, direct = false }: {
  runtime: RuntimeState | null; approved: boolean; onApprove: (value: boolean) => void
  projectName?: string; projectId?: string
  leading?: ReactNode; children?: ReactNode; compact?: boolean; direct?: boolean; disabled: boolean; onAction: (operation: Operation, message: string) => void
}) {
  const drift = runtime?.state === "stopped" && runtime.desired === "running"
  const blocked = disabled || (!compact && !approved)
  const verified = Boolean(runtime?.activeRelease && runtime.activeRelease === runtime.lastGoodRelease)
  const confirmation = useActionConfirmation(
    JSON.stringify([projectId, projectName, runtime]), !blocked && compact,
  )
  const invoke = async (operation: Operation, message: string, label: string) => {
    const target = projectName ? projectName + " (trusted Node application)" : "this trusted Node application"
    if (direct || !compact || await confirmation.confirm({
      title: operation === "start" ? drift ? "Check and start Node application" : "Start Node application" : operation === "restart" ? "Restart Node application" : drift ? "Confirm stopped state" : "Stop Node application",
      description: label + " " + target + "?",
      confirmLabel: operation === "stop" && drift ? "Confirm stopped state" : operation[0].toUpperCase() + operation.slice(1),
    })) onAction(operation, message)
  }
  const restart = (!compact || (runtime?.state === "running" && verified)) && <Button variant="outline" disabled={blocked || runtime?.state !== "running" || !verified}
    onClick={() => invoke("restart", "Owned Node service restarted and readiness verified.", "Restart")}>
    <RotateCw aria-hidden="true" />{compact ? "Restart" : "Restart service"}
  </Button>
  return <section aria-label="Node runtime actions" className="space-y-2">
    {!compact && <label className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0" aria-label="Approve local Node execution" checked={approved}
        onChange={event => onApprove(event.target.checked)} />
      Approve runtime actions for this trusted application.
    </label>}
    <div className="flex flex-wrap gap-2">
      {leading}
      {(!compact || (runtime?.state === "stopped" && verified)) && <Button variant={compact ? "default" : "outline"} disabled={blocked || runtime?.state !== "stopped" || !verified}
        onClick={() => invoke("start", "Previously verified Node release started and readiness confirmed.", drift ? "Check and start" : "Start")}>
        <Play aria-hidden="true" />{drift ? "Check and start" : compact ? "Start" : "Start stopped service"}
      </Button>}
      {compact && restart}
      {(!compact || runtime?.state === "running" || drift) && <Button variant="outline" disabled={blocked || !(runtime?.state === "running" || drift)}
        onClick={() => invoke("stop", "Owned Node service stopped.", drift ? "Confirm stopped state for" : "Stop")}>
        <Square aria-hidden="true" />{drift ? "Confirm stopped state" : compact ? "Stop" : "Stop owned service"}
      </Button>}
      {!compact && restart}
      {children}
    </div>
    {drift && <p role="status" className="text-sm text-muted-foreground">
      {compact ? "Process stopped. Check and start, or confirm stopped state before removal." : "Process is down, but its saved target is running. Approve a checked start or confirm stopped state before removal."}
    </p>}
    {confirmation.dialog}
  </section>
}
