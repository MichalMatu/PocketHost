import { useCallback } from "react"
import { Button } from "@/components/ui/button"

export function OperationRecovery({ message, onOpenLogs, onCheck, checkLabel = "Check application", focusCheck = false }: {
  message?: string
  onOpenLogs?: () => void
  onCheck?: () => void
  checkLabel?: string
  focusCheck?: boolean
}) {
  const checkRef = useCallback((button: HTMLButtonElement | null) => {
    if (!focusCheck || !button) return
    const doc = button.ownerDocument
    const active = doc.activeElement
    if (!active || active === doc.body || active === doc.documentElement || !active.isConnected)
      button.focus({ preventScroll: true })
  }, [focusCheck])
  if (!message && !onOpenLogs && !onCheck) return null
  return <section aria-label="Operation recovery" className="space-y-2">
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    {(onCheck || onOpenLogs) && <div className="flex flex-wrap gap-2">
      {onCheck && <Button ref={checkRef} variant="outline" onClick={onCheck}>{checkLabel}</Button>}
      {onOpenLogs && <Button variant="outline" onClick={onOpenLogs}>Open Logs</Button>}
    </div>}
  </section>
}
