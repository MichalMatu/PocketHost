import { useState, type FormEvent } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { panelAuthAction, usePanelAuth } from "./panel-auth-client"

export function PanelAccountCard() {
  const context = usePanelAuth()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState<"logout" | "password" | null>(null)
  const [error, setError] = useState("")
  if (!context) return null
  const { status, refresh } = context

  async function perform(action: "logout" | "password") {
    if (busy) return
    if (action === "password" && (next !== confirm || new TextEncoder().encode(next).length < 12 ||
      new TextEncoder().encode(next).length > 128)) {
      setError("Enter matching passwords of 12–128 UTF-8 bytes.")
      return
    }
    setBusy(action); setError("")
    try {
      await panelAuthAction(action, action === "logout" ? {} : { currentPassword: current, newPassword: next })
      const observed = await refresh()
      if (!observed || observed.authenticated) throw new Error("Account operation unconfirmed.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Account operation unconfirmed.")
      // A transport failure may still have revoked the session.
      void refresh()
    } finally {
      setCurrent(""); setNext(""); setConfirm(""); setBusy(null)
    }
  }

  return <Card>
    <CardHeader><CardTitle><h2>Administrator account</h2></CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {status.state === "unconfigured" && <>
        <p>Not configured · Trusted LAN</p>
        <p className="text-sm text-muted-foreground">Create the administrator on the local Termux console. The panel remains accessible until setup.</p>
      </>}
      {status.authenticated && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{status.username}</span>
          <Button variant="outline" disabled={!!busy} onClick={() => void perform("logout")}>
            {busy === "logout" && <LoadingSpinner inline size="sm" />} Sign out
          </Button>
        </div>
        <form className="space-y-4" onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault(); void perform("password")
        }}>
          <Field>
            <FieldLabel htmlFor="panel-current-password">Current password</FieldLabel>
            <Input id="panel-current-password" type="password" autoComplete="current-password" required
              maxLength={128} disabled={!!busy} value={current} onChange={event => setCurrent(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="panel-new-password">New password</FieldLabel>
            <Input id="panel-new-password" type="password" autoComplete="new-password" required
              maxLength={128} disabled={!!busy} value={next} onChange={event => setNext(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="panel-confirm-password">Repeat password</FieldLabel>
            <Input id="panel-confirm-password" type="password" autoComplete="new-password" required
              maxLength={128} disabled={!!busy} value={confirm} onChange={event => setConfirm(event.target.value)} />
          </Field>
          <Button type="submit" disabled={!!busy || !current || !next || !confirm}>
            {busy === "password" && <LoadingSpinner inline size="sm" />} Change password
          </Button>
        </form>
        <p className="text-sm text-muted-foreground">Recover access on the local Termux console.</p>
      </>}
      {error && <FieldError>{error}</FieldError>}
    </CardContent>
  </Card>
}
