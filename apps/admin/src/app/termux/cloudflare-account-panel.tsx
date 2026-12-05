import * as React from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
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

export function CloudflareAccountPanel({ refreshToken = 0 }: { refreshToken?: number }) {
  const [status, setStatus] = React.useState<Status | null>(null)
  const [inventory, setInventory] = React.useState<Inventory | null>(null)
  const [token, setToken] = React.useState("")
  const [account, setAccount] = React.useState("")
  const [zone, setZone] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [reading, setReading] = React.useState(true)
  const [failed, setFailed] = React.useState(false)
  const notify = useHostingToast()
  const { confirm, dialog } = useActionConfirmation("cloudflare-account", !busy && !reading && !!status?.configured)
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
    notify(name === "test" ? "Checking Cloudflare account" : name === "save" ? "Saving Cloudflare configuration" : "Removing local configuration")
    try {
      const raw = await accountRequest(name === "remove" ? { name } : {
        name, content: token, path: account, ...(name === "save" ? { destination: zone } : {}),
      })
      if (name === "test") {
        const result = inventorySchema.parse(raw)
        setInventory(result); setAccount(result.account?.id ?? "")
        setZone(previous => result.zones.some(item => item.id === previous) ? previous : result.zones.length === 1 ? result.zones[0]!.id : "")
        notify(result.account ? "Cloudflare account verified" : result.accounts.length ? "Select an account and test connection" : "No accessible Cloudflare accounts", "info")
      } else {
        const result = name === "save" ? saveSchema.parse(raw) : statusSchema.parse(raw)
        lastStatus.current = result
        setStatus(result); setAccount(result.account?.id ?? ""); setZone(result.zone?.id ?? "")
        setInventory(name === "save" ? saveSchema.parse(raw).inventory : null)
        setToken(""); setFailed(false)
        notify(name === "save" ? "Cloudflare account saved" : "Local Cloudflare configuration removed", "success")
      }
    } catch {
      setInventory(null)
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
  return <Card>
    <CardHeader><CardTitle><h2>Cloudflare Account</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <RefreshStatus pending={reading} pageRead>{failed ? "Configuration unavailable" : status?.configured ? "Configured locally" : status ? "Not configured" : "Reading configuration"}</RefreshStatus>
      <div className="space-y-2">
        <label htmlFor="cloudflare-api-token">API Token</label>
        <Input id="cloudflare-api-token" type="password" autoComplete="off" maxLength={256}
          placeholder={status?.configured ? "Stored token" : "Enter API token"} value={token} disabled={disabled}
          onChange={event => { setToken(event.target.value); setInventory(null); setAccount(""); setZone("") }} />
      </div>
      <Choice label="Account" value={account} items={accounts} disabled={disabled || !accounts.length}
        empty="Select account" onChange={value => { setAccount(value); setZone("") }} />
      <Choice label="Domain" value={zone} items={zones} disabled={disabled || !verified || !zones.length}
        empty="Select domain" onChange={setZone} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled || (!token && !status?.configured)}
          onClick={() => void act("test")}>Test connection</Button>
        <Button type="button" disabled={disabled || !verified || (!!zones.length && !zone)}
          onClick={() => void act("save")}>Save</Button>
        <Button type="button" variant="outline" disabled={disabled || !status?.configured}
          onClick={() => void confirm({ title: "Remove Cloudflare configuration?",
            description: "Only the local PocketHost account configuration will be removed. Cloudflare resources will not change.",
            confirmLabel: "Remove", destructive: true }).then(accepted => { if (accepted) return act("remove") })}>Remove</Button>
      </div>
      <section className="space-y-2 border-t pt-3" aria-label="Named tunnels">
        <h3 className="font-medium">Named tunnels</h3>
        <p className="text-sm text-muted-foreground">{verifiedInventory ? verifiedInventory.tunnels.length + " found" : "Test connection to read tunnels"}</p>
        {verifiedInventory && verifiedInventory.tunnels.map(item => <p key={item.id} className="text-sm break-words">{item.name}</p>)}
      </section>
      {dialog}
    </CardContent>
  </Card>
}
