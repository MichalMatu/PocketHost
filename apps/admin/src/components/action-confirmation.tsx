import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

export type ConfirmationOptions = {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  expectedText?: string
}
export type ConfirmAction = (options: ConfirmationOptions) => Promise<boolean>
type Pending = { scope: string; options: ConfirmationOptions; resolve: (accepted: boolean) => void }

/** One owner-scoped pending decision. A changed target, lost eligibility or unmount cancels it. */
export function useActionConfirmation(scope: string, enabled = true) {
  const [pending, setPending] = React.useState<Pending | null>(null)
  const [typed, setTyped] = React.useState("")
  const current = React.useRef<Pending | null>(null)
  const live = React.useRef<{ scope: string; enabled: boolean } | null>(null)
  const cancelRef = React.useRef<HTMLButtonElement>(null)
  const inputId = React.useId()

  React.useLayoutEffect(() => {
    live.current = { scope, enabled }
    return () => {
      live.current = null
      const previous = current.current
      current.current = null
      if (previous) {
        setPending(value => value === previous ? null : value)
        previous.resolve(false)
      }
    }
  }, [scope, enabled])

  const confirm: ConfirmAction = React.useCallback(options => {
    if (!live.current?.enabled || live.current.scope !== scope || current.current)
      return Promise.resolve(false)
    return new Promise<boolean>(resolve => {
      const request = { scope, options, resolve }
      current.current = request
      setTyped("")
      setPending(request)
    })
  }, [scope])

  const request = enabled && pending?.scope === scope ? pending : null
  const settle = (accepted: boolean) => {
    if (!request || current.current !== request) return
    if (accepted && (request.options.expectedText !== undefined && typed !== request.options.expectedText)) return
    const valid = live.current?.enabled && live.current.scope === request.scope
    current.current = null
    setPending(null)
    request.resolve(accepted && Boolean(valid))
  }

  const dialog = request && <Dialog open onOpenChange={open => { if (!open) settle(false) }}>
    <DialogContent showCloseButton={false} initialFocus={cancelRef}>
      <DialogHeader>
        <DialogTitle>{request.options.title}</DialogTitle>
        <DialogDescription className="whitespace-pre-line break-words">{request.options.description}</DialogDescription>
      </DialogHeader>
      {request.options.expectedText !== undefined && <div className="space-y-2 pb-2">
        <label htmlFor={inputId}>Type &quot;{request.options.expectedText}&quot; to confirm</label>
        <Input id={inputId} value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" />
      </div>}
      <DialogFooter>
        <Button ref={cancelRef} type="button" variant="outline" onClick={() => settle(false)}>Cancel</Button>
        <Button type="button" variant={request.options.destructive ? "destructive" : "default"}
          disabled={request.options.expectedText !== undefined && typed !== request.options.expectedText}
          onClick={() => settle(true)}>{request.options.confirmLabel}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
  return { confirm, dialog }
}
