import { useState, type FormEvent } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { panelAuthAction, setPanelLoginRequired, usePanelAuth } from "./panel-auth-client"
import { useActionConfirmation } from "@/components/action-confirmation"

export function PanelAccountCard() {
  const context = usePanelAuth()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [passwordError, setPasswordError] = useState("")
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState<"logout" | "password" | "login-mode" | null>(null)
  const [error, setError] = useState("")
  const confirmation = useActionConfirmation(JSON.stringify(context?.status ?? null), !!context && !busy)
  if (!context) return null
  const { status, refresh } = context
  const loginRequired = status.loginRequired !== false

  async function changeLoginMode() {
    if (busy || !status.localControl) return
    if (loginRequired && !await confirmation.confirm({
      title: "Disable panel login?",
      description: "On-device development access allows local management without a sign-in. LAN and remote access still require authentication. Your account and password remain saved.",
      confirmLabel: "Disable login",
      destructive: true,
    })) return
    setBusy("login-mode"); setError("")
    try {
      await setPanelLoginRequired(!loginRequired)
      const observed = await refresh()
      if (!observed || observed.state !== "configured" ||
          (observed.loginRequired !== false) !== !loginRequired) throw new Error("Login setting unconfirmed.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Login setting unconfirmed.")
      void refresh()
    } finally { setBusy(null) }
  }

  function changePasswordDialog(open: boolean) {
    if (busy === "password") return
    setPasswordOpen(open)
    setPasswordError("")
    setCurrent(""); setNext(""); setConfirm("")
  }

  async function perform(action: "logout" | "password") {
    if (busy) return
    if (action === "password" && (next !== confirm || new TextEncoder().encode(next).length < 12 ||
      new TextEncoder().encode(next).length > 128)) {
      setPasswordError("Enter matching passwords of 12–128 UTF-8 bytes.")
      return
    }
    setBusy(action); setError(""); setPasswordError("")
    try {
      await panelAuthAction(action, action === "logout" ? {} : { currentPassword: current, newPassword: next })
      const observed = await refresh()
      if (!observed || observed.authenticated) throw new Error("Account operation unconfirmed.")
      if (action === "password") setPasswordOpen(false)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Account operation unconfirmed."
      if (action === "password") setPasswordError(message)
      else setError(message)
      // A transport failure may still have revoked the session.
      void refresh()
    } finally {
      setCurrent(""); setNext(""); setConfirm(""); setBusy(null)
    }
  }

  return <Card>
    <CardHeader><CardTitle><h2>Administrator account</h2></CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {status.localControl ? <div className="flex flex-wrap items-center justify-between gap-2">
        <span>Require sign-in on this device: <strong>{loginRequired ? "On" : "Off"}</strong></span>
        <Button variant="outline" disabled={!!busy} onClick={() => void changeLoginMode()}>
          {busy === "login-mode" && <LoadingSpinner inline size="sm" />}
          {loginRequired ? "Disable login" : "Enable login"}
        </Button>
      </div> : <p className="text-sm text-muted-foreground">Sign-in required for network access.</p>}
      {!loginRequired && <p className="text-sm text-muted-foreground">Development access · on-device only.</p>}
      {status.authenticated && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{status.username}</span>
          <div className="flex flex-wrap gap-2">
        <Dialog open={passwordOpen} onOpenChange={changePasswordDialog}>
          <DialogTrigger render={<Button variant="outline" disabled={!!busy} />}>Change password</DialogTrigger>
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>Change password</DialogTitle>
              <DialogDescription>Changing your password signs you out.</DialogDescription>
            </DialogHeader>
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
          {passwordError && <FieldError>{passwordError}</FieldError>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={!!busy} onClick={() => changePasswordDialog(false)}>Cancel</Button>
          <Button type="submit" disabled={!!busy || !current || !next || !confirm}>
            {busy === "password" && <LoadingSpinner inline size="sm" />} Change password
          </Button>
          </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
            <Button variant="outline" disabled={!!busy} onClick={() => void perform("logout")}>
              {busy === "logout" && <LoadingSpinner inline size="sm" />} Sign out
            </Button>
          </div>
        </div>
        
      </>}
      {error && <FieldError>{error}</FieldError>}
      {confirmation.dialog}
    </CardContent>
  </Card>
}
