import * as React from "react"
import { z } from "zod"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RefreshStatus } from "@/components/refresh-status"
import { useHostingToast } from "@/app/use-hosting-toast"
import { useActionConfirmation } from "@/components/action-confirmation"

const entry = z.object({ id: z.string().min(1).max(36), name: z.string().min(1).max(253) }).strict()
const statusSchema = z.object({ configured: z.boolean(), account: entry.nullable(), zone: entry.nullable() }).strict()
const inventorySchema = z.object({
  accounts: z.array(entry).max(400), account: entry.nullable(),
  zones: z.array(entry).max(400), tunnels: z.array(entry).max(400),
}).strict()
const saveSchema = statusSchema.extend({ inventory: inventorySchema }).strict()
type Status = z.infer<typeof statusSchema>
type Inventory = z.infer<typeof inventorySchema>

async function accountRequest(input?: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(input ? "/api/v1/termux-admin" : "/api/v1/termux-admin?mode=cloudflare-account", {
    method: input ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(25000),
    ...(input ? { headers: { "Content-Type": "application/json", "X-Pockethost-Intent": "termux-admin" },
      body: JSON.stringify({ action: "cloudflare-account", ...input }) } : {}),
  })
  if (!response.ok) throw Error("unavailable")
  return response.json()
}

function Choice({ label, value, items, disabled, onChange, empty }: {
  label: string; value: string; items: { id: string; name: string }[];
  disabled: boolean; onChange: (value: string) => void; empty: string
}) {
  const id = React.useId()
  return <div className="space-y-2">
    <label htmlFor={id}>{label}</label>
    <Select value={value || null} disabled={disabled}
      onValueChange={next => onChange(next ?? "")}>
      <SelectTrigger id={id} className="w-full"><SelectValue placeholder={empty}>
        {items.find(item => item.id === value)?.name}
      </SelectValue></SelectTrigger>
      <SelectContent>{items.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
    </Select>
  </div>
}

export function CloudflareAccountPanel({ refreshToken = 0, localControlsOnly = false }: { refreshToken?: number; localControlsOnly?: boolean }) {
  const [editing, setEditing] = React.useState(false)
  const [status, setStatus] = React.useState<Status | null>(null)
  const [inventory, setInventory] = React.useState<Inventory | null>(null)
  const [token, setToken] = React.useState("")
  const [account, setAccount] = React.useState("")
  const [zone, setZone] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [reading, setReading] = React.useState(true)
  const [failed, setFailed] = React.useState(false)
  const [operationError, setOperationError] = React.useState<"test" | "save" | "remove" | null>(null)
  const notify = useHostingToast()
  const { confirm, dialog } = useActionConfirmation("cloudflare-account", !busy && !reading && !failed && operationError !== "save" && operationError !== "remove" && !!status?.configured)
  const inFlight = React.useRef(false)
  const lastStatus = React.useRef<Status | null>(null)
  React.useEffect(() => {
    if (inFlight.current) return
    const controller = new AbortController()
    void Promise.resolve().then(() => { if (!controller.signal.aborted) setReading(true) })
    void accountRequest(undefined, controller.signal).then(raw => statusSchema.parse(raw)).then(value => {
      if (controller.signal.aborted || inFlight.current) return
      const previous = lastStatus.current
      lastStatus.current = value
      setStatus(value); setFailed(false)
      setOperationError(previous => previous === "test" ? previous : null)
      if (!previous || previous.configured !== value.configured ||
          previous.account?.id !== value.account?.id || previous.zone?.id !== value.zone?.id) {
        setInventory(null); setAccount(value.account?.id ?? ""); setZone(value.zone?.id ?? "")
      }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setReading(false) })
    return () => controller.abort()
  }, [refreshToken])

  async function act(name: "test" | "save" | "remove") {
    if (inFlight.current || reading) return
    inFlight.current = true
    setBusy(true)
    setOperationError(null)
    notify(name === "test" ? "Checking Cloudflare account" : name === "save" ? "Saving Cloudflare configuration" : "Removing local configuration")
    try {
      const raw = await accountRequest(name === "remove" ? { name } : {
        name, content: token, path: account, ...(name === "save" ? { destination: zone } : {}),
      })
      if (name === "test") {
        const result = inventorySchema.parse(raw)
        setInventory(result); setAccount(result.account?.id ?? "")
        setZone(previous => result.zones.some(item => item.id === previous) ? previous : "")
        notify(result.account ? "Cloudflare account verified" : result.accounts.length ? "Select an account and test connection" : "No accessible Cloudflare accounts", "info")
      } else {
        const result = name === "save" ? saveSchema.parse(raw) : statusSchema.parse(raw)
        lastStatus.current = result
        setStatus(result); setAccount(result.account?.id ?? ""); setZone(result.zone?.id ?? "")
        setInventory(name === "save" ? saveSchema.parse(raw).inventory : null)
        setToken(""); setFailed(false); setEditing(false)
        notify(name === "save" ? "Cloudflare account saved" : "Local Cloudflare configuration removed", "success")
      }
    } catch {
      setInventory(null)
      setOperationError(name)
      notify("Cloudflare operation failed or could not be confirmed", "warning")
    } finally {
      inFlight.current = false; setBusy(false)
    }
  }

  const accounts = inventory?.accounts ?? (status?.account ? [status.account] : [])
  const verifiedInventory = inventory?.account?.id === account ? inventory : null
  const verified = verifiedInventory !== null
  const zones = verifiedInventory ? verifiedInventory.zones : status?.account?.id === account && status.zone ? [status.zone] : []
  const disabled = busy || reading || failed
  const dirty = !status?.configured || token !== "" || account !== status.account?.id || zone !== (status.zone?.id ?? "")
  const needsReadback = operationError === "save" || operationError === "remove"
  const localLabel = status?.configured ? "Configured locally" : "Not configured"
  const statusLabel = failed ? "Configuration unavailable" : !status ? "Reading configuration" :
    needsReadback ? "Change unconfirmed · refresh to check" : operationError === "test" ? localLabel + " · connection test failed" :
    verified ? dirty ? "Connection verified · not saved" : "Configured locally · connection verified" :
    inventory?.accounts.length ? "Select an account and test connection" : inventory ? "No accessible Cloudflare accounts" :
    status.configured ? dirty ? "Configured locally · changes unverified" : "Configured locally · connection not verified" : "Not configured"
  const showForm = !localControlsOnly && (editing || !!status?.configured || !!token || !!inventory || !!operationError)
  return <Card>
    <CardHeader><CardTitle><h2>Cloudflare Account</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <RefreshStatus pending={reading} pageRead>{statusLabel}</RefreshStatus>
      {localControlsOnly && <p className="text-sm text-muted-foreground">Manage Cloudflare credentials on the local panel.</p>}
      {!localControlsOnly && !showForm && status && !failed && <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Connect an account to publish on your own domain. Temporary HTTPS does not require an account.</p>
        <Button type="button" disabled={disabled} onClick={() => setEditing(true)}>Configure Cloudflare</Button>
      </div>}
      {showForm && <>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="cloudflare-api-token">API Token</label>
          <a className={buttonVariants({ variant: "link" })}
            href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer">Create API token ↗</a>
        </div>
        <Input id="cloudflare-api-token" type="password" autoComplete="off" maxLength={256}
          placeholder={status?.configured ? "Stored token" : "Enter API token"} value={token} disabled={disabled}
          onChange={event => {
            setToken(event.target.value); setInventory(null)
            if (!needsReadback) setOperationError(null)
            setAccount(event.target.value ? "" : status?.account?.id ?? "")
            setZone(event.target.value ? "" : status?.zone?.id ?? "")
          }} />
        <p className="text-sm text-muted-foreground">Required read permissions: Account Settings, Cloudflare Tunnel, Zone.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
      <Choice label="Account" value={account} items={accounts} disabled={disabled || needsReadback || !accounts.length}
        empty="Select account" onChange={value => { setAccount(value); setZone(""); setOperationError(null) }} />
      <Choice label="Default domain (optional)" value={zone || "none"} items={[{ id: "none", name: "No default domain" }, ...zones]}
        disabled={disabled || needsReadback || !verified} empty="No default domain" onChange={value => setZone(value === "none" ? "" : value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled || needsReadback || (!token && !status?.configured)}
          onClick={() => void act("test")}>Test connection</Button>
        <Button type="button" disabled={disabled || needsReadback || !verified || !dirty}
          onClick={() => void act("save")}>Save</Button>
        {status?.configured && <Button type="button" variant="outline" disabled={disabled || needsReadback || !status?.configured}
          onClick={() => void confirm({ title: "Remove Cloudflare configuration?",
            description: "Only the local PocketHost account configuration will be removed. Cloudflare resources will not change.",
            confirmLabel: "Remove", destructive: true }).then(accepted => { if (accepted) return act("remove") })}>Remove</Button>}
        {!status?.configured && !needsReadback && <Button type="button" variant="outline" disabled={disabled}
          onClick={() => { setEditing(false); setToken(""); setInventory(null); setAccount(""); setZone(""); setOperationError(null) }}>Cancel</Button>}
      </div>
      {verifiedInventory && verifiedInventory.tunnels.length > 0 && <section className="space-y-2 border-t pt-3" aria-label="Named tunnels">
        <h3 className="font-medium">Named tunnels</h3>
        <p className="text-sm text-muted-foreground">{verifiedInventory ? verifiedInventory.tunnels.length + " found" : "Test connection to read tunnels"}</p>
        {verifiedInventory && verifiedInventory.tunnels.map(item => <p key={item.id} className="text-sm break-words">{item.name}</p>)}
      </section>}
      </>}
      {dialog}
    </CardContent>
  </Card>
}
