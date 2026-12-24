import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { lockHostingOwner, unlockHostingOwner, useHostingOwnerToken, type HostingSecurity } from "./hosting-session"

export function HostingOwnerUnlock({ configured, onChanged }: {
  configured: boolean | null; onChanged?: (status?: HostingSecurity) => void
}) {
  const token = useHostingOwnerToken()
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [failed, setFailed] = useState(false)
  if (configured === false) return <p className="text-sm text-muted-foreground">Owner token is not configured. Protected management is locked.</p>
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-52 flex-1 items-center gap-2 text-sm">
        <span className="shrink-0">Owner token</span>
        <Input aria-label="Owner token" type="password" autoComplete="off" value={draft}
          disabled={busy} onChange={event => { setDraft(event.target.value); setFeedback(""); setFailed(false) }} />
      </label>
      <Button disabled={busy || draft.length < 32} onClick={() => {
        if (busy) return
        setBusy(true); setFeedback(""); setFailed(false)
        void unlockHostingOwner(draft).then(status => {
          setDraft(""); setFeedback("Owner access unlocked."); onChanged?.(status)
        }).catch(error => {
          setFailed(true); setFeedback(error instanceof Error ? error.message : "Owner access unconfirmed.")
        }).finally(() => setBusy(false))
      }}>Unlock management</Button>
      <Button variant="outline" disabled={!token && !draft && !busy} onClick={() => {
        lockHostingOwner(); setDraft(""); setFailed(false); setFeedback("Owner access locked."); onChanged?.()
      }}>Lock</Button>
    </div>
    {feedback && <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{feedback}</p>}
  </div>
}
