import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { panelAuthAction, usePanelAuth } from "./panel-auth-client"

export function RemotePanelSignOut() {
  const panel = usePanelAuth()
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  if (!panel || !("entry" in panel.status) || panel.status.entry !== "remote" || !panel.status.authenticated) return null
  const { refresh } = panel

  async function signOut() {
    if (pending.current) return
    pending.current = true
    setBusy(true); setError("")
    try {
      await panelAuthAction("logout", {})
    } catch {
      // A transport failure can still have ended the session; observe it first.
    }
    try {
      const observed = await refresh()
      if (!observed || observed.authenticated) setError("Sign-out unconfirmed.")
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <div>
    <Button variant="outline" type="button" disabled={busy} onClick={() => void signOut()}>
      {busy && <LoadingSpinner inline size="sm" />} Sign out
    </Button>
    {error && <FieldError>{error}</FieldError>}
  </div>
}
