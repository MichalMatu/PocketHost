import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { activatePanelAccount, panelAuthAction, readPanelApproval, type PanelAuthStatus } from "./panel-auth-client"

export function PanelAccountApproval({ action, refresh, onCancel }: {
  action: "setup" | "recover"
  refresh: () => Promise<PanelAuthStatus | null>
  onCancel?: () => void
}) {
  const [proof, setProof] = useState("")
  const [code, setCode] = useState("")
  const [approved, setApproved] = useState(false)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const raw = ["127.0.0.1", "localhost"].includes(window.location.hostname)
  const setup = action === "setup"
  const title = setup ? "Create administrator" : "Recover account"
  const formReady = setup || (proof !== "" && approved)

  useEffect(() => {
    if (action !== "recover" || !proof || busy) return
    let disposed = false
    let pending = false
    async function observe() {
      if (pending || document.visibilityState !== "visible") return
      pending = true
      try {
        const observed = await readPanelApproval("recover", proof)
        if (!disposed) { setCode(observed.code); setApproved(observed.approved); setError("") }
      } catch {
        if (!disposed) { setApproved(false); setError("Approval status unavailable. Check the connection.") }
      } finally { pending = false }
    }
    const observeVisible = () => { if (document.visibilityState === "visible") void observe() }
    observeVisible()
    document.addEventListener("visibilitychange", observeVisible)
    const timer = window.setInterval(observeVisible, 3000)
    return () => {
      disposed = true
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", observeVisible)
    }
  }, [action, proof, busy])

  function begin() {
    setError(""); setApproved(false); setCode("")
    setProof(Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join(""))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !formReady) return
    const length = new TextEncoder().encode(password).length
    if (password !== confirm || length < 12 || length > 128) {
      setError("Enter matching passwords of 12–128 UTF-8 bytes.")
      return
    }
    setBusy(true); setError("")
    try {
      if (setup) await panelAuthAction("setup", { username, password })
      else await activatePanelAccount("recover", proof, username, password)
      setProof(""); setCode(""); setApproved(false)
      if (!(await refresh())?.authenticated) onCancel?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Account operation unconfirmed.")
      void refresh()
    } finally { setPassword(""); setConfirm(""); setBusy(false) }
  }

  if (raw) return <div className="space-y-2">
    <p className="text-sm text-muted-foreground">Open the dedicated local administrator address to continue.</p>
    <Button onClick={() => window.location.assign("http://127.0.0.2:" + (window.location.port || "8787") + "/security")}>Open administrator</Button>
  </div>
  return <div className="space-y-4">
    {!setup && !proof && <>
      <p className="text-sm text-muted-foreground">Approve this browser through your paired Local Agent. No terminal or password sharing.</p>
      {window.location.protocol === "http:" && window.location.hostname !== "127.0.0.2" &&
        <p className="text-sm text-muted-foreground">Private LAN HTTP is not encrypted. Devices on the network may intercept passwords or sessions. Continue only on a trusted network.</p>}
      <Button onClick={begin}>{window.location.protocol === "http:" && window.location.hostname !== "127.0.0.2" ? title + " over HTTP" : title}</Button>
    </>}
    {!setup && proof && !approved && <>
      <Field>
        <FieldLabel htmlFor="panel-approval-code">Request ID</FieldLabel>
        <Input id="panel-approval-code" value={code} readOnly onFocus={event => event.target.select()} />
      </Field>
      <p className="text-sm text-muted-foreground">Send only this request ID to your PocketHost chat for Local Agent approval. Keep this page open.</p>
      <div role="status" className="text-sm flex items-center gap-2"><LoadingSpinner inline size="sm" /> Waiting for approval…</div>
      <Button variant="outline" onClick={() => { setProof(""); setCode(""); setError("") }}>Cancel request</Button>
    </>}
    {formReady && <form className="space-y-4" onSubmit={event => void submit(event)}>
      {setup && window.location.protocol === "http:" && window.location.hostname !== "127.0.0.2" &&
        <p className="text-sm text-muted-foreground">First administrator on your trusted LAN. HTTP is not encrypted.</p>}
      <Field>
        <FieldLabel htmlFor="panel-approval-username">Username</FieldLabel>
        <Input id="panel-approval-username" autoComplete="username" required maxLength={64} disabled={busy}
          value={username} onChange={event => setUsername(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="panel-approval-password">New password</FieldLabel>
        <Input id="panel-approval-password" type="password" autoComplete="new-password" required maxLength={128}
          disabled={busy} value={password} onChange={event => setPassword(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="panel-approval-confirm">Repeat password</FieldLabel>
        <Input id="panel-approval-confirm" type="password" autoComplete="new-password" required maxLength={128}
          disabled={busy} value={confirm} onChange={event => setConfirm(event.target.value)} />
      </Field>
      <Button type="submit" disabled={busy || !username || !password || !confirm}>
        {busy && <LoadingSpinner inline size="sm" />} {title}
      </Button>
    </form>}
    {error && <FieldError>{error}</FieldError>}
    {onCancel && <Button variant="ghost" disabled={busy} onClick={onCancel}>Back to sign in</Button>}
  </div>
}
