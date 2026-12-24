import { useCallback, useEffect, useRef, useState, type ReactNode, type FormEvent } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { ContentLoading } from "@/components/content-loading"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { PanelAuthContext, panelAccessAllowed, panelAuthAction, readPanelAuth, type PanelAuthStatus } from "./panel-auth-client"
import { lockHostingOwner } from "./hosting-session"
import { PanelAccountApproval } from "./panel-account-approval"

function LoginForm({ refresh, canRecover }: { refresh: () => Promise<PanelAuthStatus | null>; canRecover: boolean }) {
  const [recovering, setRecovering] = useState(false)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError("")
    try {
      await panelAuthAction("login", { username, password })
      if (!(await refresh())?.authenticated) throw new Error("Sign-in unconfirmed.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in refused.")
    } finally {
      setPassword(""); setBusy(false)
    }
  }
  if (canRecover && recovering) return <PanelAccountApproval action="recover" refresh={refresh} onCancel={() => setRecovering(false)} />
  return <form className="space-y-4" onSubmit={event => void submit(event)}>
    <Field>
      <FieldLabel htmlFor="panel-login-username">Username</FieldLabel>
      <Input id="panel-login-username" autoComplete="username" required maxLength={64}
        value={username} disabled={busy} onChange={event => setUsername(event.target.value)} />
    </Field>
    <Field>
      <FieldLabel htmlFor="panel-login-password">Password</FieldLabel>
      <Input id="panel-login-password" type="password" autoComplete="current-password" required
        maxLength={128} value={password} disabled={busy} onChange={event => setPassword(event.target.value)} />
    </Field>
    {error && <FieldError>{error}</FieldError>}
    <Button className="w-full" type="submit" disabled={busy || !username || !password}>
      {busy && <LoadingSpinner inline size="sm" />} Sign in
    </Button>
    {canRecover && <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => { setPassword(""); setError(""); setRecovering(true) }}>Forgot password?</Button>}
  </form>
}

/** Only an observed server state admits the existing panel. The server
 * remains the authorization boundary for every management request. */
export function PanelAuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PanelAuthStatus | null>(null)
  const [failed, setFailed] = useState(false)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++sequence.current
    try {
      const observed = await readPanelAuth()
      if (current !== sequence.current) return null
      if (observed.state !== "unconfigured") lockHostingOwner()
      setStatus(observed); setFailed(false)
      return observed
    } catch {
      if (current === sequence.current) { setStatus(null); setFailed(true) }
      return null
    }
  }, [])
  useEffect(() => {
    void Promise.resolve().then(refresh)
    const observe = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    window.addEventListener("focus", observe)
    document.addEventListener("visibilitychange", observe)
    const timer = window.setInterval(observe, 30_000)
    return () => {
      sequence.current++
      window.removeEventListener("focus", observe)
      document.removeEventListener("visibilitychange", observe)
      window.clearInterval(timer)
    }
  }, [refresh])

  if (status && panelAccessAllowed(status)) {
    return <PanelAuthContext.Provider value={{ status, refresh }}>{children}</PanelAuthContext.Provider>
  }
  return <main className="flex min-h-svh items-center justify-center bg-background px-4 text-foreground">
    <Card className="w-full max-w-sm">
      <CardHeader><CardTitle><h1>PocketHost</h1></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {!status && !failed && <ContentLoading rows={2} label="Checking account" />}
        {failed && <>
          <FieldError>Authentication status unavailable.</FieldError>
          <Button variant="outline" onClick={() => void refresh()}>Retry</Button>
        </>}
        {status?.state === "invalid" && <>
          <FieldError>Account storage requires local review.</FieldError>
          <Button variant="outline" onClick={() => void refresh()}>Retry</Button>
        </>}
        {status?.state === "unconfigured" && (status.localControl
          ? <PanelAccountApproval action="setup" refresh={refresh} />
          : <FieldError>Complete administrator setup on the PocketHost device.</FieldError>)}
        {status?.state === "configured" && <LoginForm refresh={refresh} canRecover={!("entry" in status && status.entry === "remote")} />}
      </CardContent>
    </Card>
  </main>
}
