import * as React from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RefreshStatus } from "@/components/refresh-status"
import { ContentLoading } from "@/components/content-loading"
import { useActionConfirmation } from "@/components/action-confirmation"
import { action } from "./admin-actions-api"

const schema = z.object({
  version: z.literal(1), addresses: z.array(z.string()), installed: z.boolean(),
  keysAvailable: z.boolean(), hostKeyAvailable: z.boolean(), username: z.string(),
  system: z.string(), state: z.enum(["not-configured", "stopped", "running", "unverified"]),
  address: z.string().nullable(), port: z.number().int(), autostart: z.boolean().nullable(),
  listener: z.enum(["open", "closed", "unverified"]),
}).strict()
type Snapshot = z.infer<typeof schema>
type Operation = "save" | "start" | "stop" | "restart" | "enable" | "disable"

export function SshServerPanel({ refreshToken = 0 }: { refreshToken?: number }) {
  const [data, setData] = React.useState<Snapshot | null>(null)
  const [address, setAddress] = React.useState("")
  const [port, setPort] = React.useState("8022")
  const [pending, setPending] = React.useState(true)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [copyError, setCopyError] = React.useState(false)
  const operationLock = React.useRef(false)
  const update = (next: Snapshot) => {
    setData(next); setAddress(next.address ?? (next.addresses.length === 1 ? next.addresses[0] ?? "" : ""))
    setPort(String(next.port))
  }
  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => { if (!controller.signal.aborted) setPending(true) })
    void fetch("/api/v1/termux-admin?mode=ssh-server", {
      method: "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    }).then(async response => {
      if (!response.ok) throw Error("unavailable")
      return schema.parse(await response.json())
    }).then(next => {
      if (!controller.signal.aborted) { update(next); setError("") }
    }).catch(() => {
      if (!controller.signal.aborted) setError("SSH status unavailable. Refresh to check.")
    }).finally(() => { if (!controller.signal.aborted) setPending(false) })
    return () => controller.abort()
  }, [refreshToken])
  const disabled = pending || busy || !!error || !data || data.state === "unverified"
  const { confirm, dialog } = useActionConfirmation(JSON.stringify([data, address, port]), !disabled)
  const editable = data?.state === "not-configured" || (data?.state === "stopped" && data.autostart === false)
  const validPort = /^\d{4,5}$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535
  const dirty = data?.state === "not-configured" || (data !== null &&
    (address !== data.address || Number(port) !== data.port))
  const portConflict = data?.state === "stopped" && data.listener === "open"
  const portUnverified = data?.state === "stopped" && data.listener === "unverified"
  const canSave = editable && dirty && data?.installed && data.hostKeyAvailable && data.addresses.includes(address) && validPort
  const canStart = data?.state === "stopped" && !dirty && data.listener === "closed" &&
    data.keysAvailable && data.hostKeyAvailable && !!data.address && data.addresses.includes(data.address)
  async function perform(name: Operation) {
    if (disabled || operationLock.current || (name === "save" && !canSave) || (name === "start" && !canStart)) return
    const descriptions: Record<Operation, string> = {
      save: "Save a separate PocketHost SSH configuration? Existing services and keys remain unchanged. The server stays stopped.",
      start: "Start the dedicated private-LAN SSH server with existing Termux authorized keys? Password login is disabled.",
      stop: "Stop the dedicated PocketHost SSH server? Active SSH sessions may disconnect.",
      restart: "Restart the dedicated PocketHost SSH server? Active sessions may disconnect.",
      enable: "Enable autostart for the dedicated SSH server?",
      disable: "Disable autostart? The dedicated service may stop.",
    }
    if (!await confirm({ title: name === "save" ? "Save SSH configuration" : name + " SSH",
      description: descriptions[name], confirmLabel: name === "save" ? "Save" : name === "start" ? "Start" : "Confirm" })) return
    if (operationLock.current) return
    operationLock.current = true; setBusy(true); setError("")
    try {
      update(schema.parse(await action<unknown>({ action: "ssh-server", name,
        ...(name === "save" ? { content: JSON.stringify({ address, port: Number(port) }) } : {}) })))
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : ""
      if (name === "start" && (reason === "SSH port already in use" || reason === "SSH port availability unverified")) {
        // The preflight refused before issuing a lifecycle operation.
        setData(previous => previous?.state === "stopped" ? { ...previous,
          listener: reason === "SSH port already in use" ? "open" : "unverified" } : previous)
      } else setError("SSH operation unconfirmed. Refresh before retrying.")
    }
    finally { operationLock.current = false; setBusy(false) }
  }
  const command = data?.address ? "ssh -p " + data.port + " " + data.username + "@" + data.address : ""
  return <Card>
    <CardHeader><CardTitle><h2>SSH Server</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3 text-sm">
      <RefreshStatus pageRead pending={pending || busy} error={!!error}>
        {error || (data?.state === "not-configured" ? "Not configured" : data?.state === "running" ? "Running" :
          data?.state === "stopped" ? "Stopped" : data ? "Ownership unverified" : "Reading SSH status…")}
      </RefreshStatus>
      {!data && pending && <ContentLoading rows={2} />}
      {data && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2"><label htmlFor="ssh-listen">Listen address</label>
            <Select value={address || null} disabled={disabled || !editable} onValueChange={v => setAddress(v ?? "")}>
              <SelectTrigger id="ssh-listen" className="w-full"><SelectValue placeholder="Select private LAN address" /></SelectTrigger>
              <SelectContent>{[...new Set([...data.addresses, ...(data.address ? [data.address] : [])])].map(value =>
                <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><label htmlFor="ssh-port">Port</label>
            <Input id="ssh-port" inputMode="numeric" value={port} disabled={disabled || !editable} onChange={event => setPort(event.target.value)} />
          </div>
          <div><p className="text-xs text-muted-foreground">Authentication</p><p>SSH keys only · {data.keysAvailable ? "existing keys available" : "authorized keys missing or unsafe"}</p></div>
          <div><p className="text-xs text-muted-foreground">Autostart</p><p>{data.autostart === null ? "Not configured" : data.autostart ? "Enabled" : "Disabled"}</p></div>
        </div>
        {!data.installed && <p>OpenSSH is not installed. Install it in Termux → Packages.</p>}
        {data.installed && !data.hostKeyAvailable && <p>OpenSSH host key is missing or unsafe.</p>}
        {data.state === "running" && <p>Listener: {data.listener === "open" ? "TCP reachable" : "Not verified"}</p>}
        {portConflict && <p role="alert" className="text-sm text-destructive">Port {data.port} already in use by another listener. Select a different port and save.</p>}
        {portUnverified && <p className="text-xs text-muted-foreground">Port {data.port} availability could not be verified. Select a different port or refresh.</p>}
        {data.address && !data.addresses.includes(data.address) && <p>The configured LAN address is no longer assigned to this device.</p>}
        <div className="flex flex-wrap gap-2">
          {editable && <Button disabled={disabled || !canSave} onClick={() => void perform("save")}>Save configuration</Button>}
          {data.state === "stopped" && <Button disabled={disabled || !canStart} onClick={() => void perform("start")}>Start SSH</Button>}
          {data.state === "running" && <>
            <Button variant="outline" disabled={disabled} onClick={() => void perform("stop")}>Stop SSH</Button>
            <Button variant="outline" disabled={disabled} onClick={() => void perform("restart")}>Restart SSH</Button>
          </>}
          {(data.state === "running" || (data.state === "stopped" && data.autostart === true)) && data.autostart !== null &&
            <Button variant="outline" disabled={disabled} onClick={() => void perform(data.autostart ? "disable" : "enable")}>{data.autostart ? "Disable autostart" : "Enable autostart"}</Button>}
        </div>
        {command && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
          <code className="break-all">{command}</code>
          <Button variant="outline" onClick={() => { void navigator.clipboard?.writeText(command).then(() => setCopyError(false)).catch(() => setCopyError(true)); if (!navigator.clipboard) setCopyError(true) }}>Copy command</Button>
          {copyError && <p className="text-xs text-muted-foreground">Copy the command manually.</p>}
        </div>}
        <p className="text-xs text-muted-foreground">System sshd: {data.system} · separate, read-only. Existing authorized keys are not changed.</p>
      </>}
      {dialog}
    </CardContent>
  </Card>
}
