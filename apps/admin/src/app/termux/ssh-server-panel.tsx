import * as React from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { RefreshStatus } from "@/components/refresh-status"
import { ContentLoading } from "@/components/content-loading"
import { useActionConfirmation } from "@/components/action-confirmation"
import { action } from "./admin-actions-api"
import { SshConnectionGuide } from "./ssh-connection-guide"
import { SshKeyLookup } from "./ssh-key-lookup"

const schema = z.object({
  version: z.literal(1), addresses: z.array(z.string()), installed: z.boolean(),
  keysAvailable: z.boolean(), hostKeyAvailable: z.boolean(), username: z.string(),
  system: z.string(), state: z.enum(["not-configured", "stopped", "running", "unverified"]),
  address: z.string().nullable(), port: z.number().int(), autostart: z.boolean().nullable(),
  listener: z.enum(["open", "closed", "unverified"]),
  keyMode: z.enum(["shared", "managed"]).nullable(),
  managedKeys: z.array(z.object({ fingerprint: z.string(), label: z.string(), type: z.literal("ssh-ed25519") }).strict()).nullable(),
}).strict()
type Snapshot = z.infer<typeof schema>
const runningStatusForGuide = (state: Snapshot["state"], running: string) =>
  state === "running" ? running : state === "stopped" ? "Stopped" : "Connection not verified"
type Operation = "save" | "start" | "stop" | "restart" | "enable" | "disable" | "key-add" | "key-remove" | "key-mode"

export function SshServerPanel({ refreshToken = 0, localControlsOnly = false }: { refreshToken?: number; localControlsOnly?: boolean }) {
  const [data, setData] = React.useState<Snapshot | null>(null)
  const [address, setAddress] = React.useState("")
  const [port, setPort] = React.useState("8022")
  const [pending, setPending] = React.useState(true)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [publicKey, setPublicKey] = React.useState("")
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
  const disabled = localControlsOnly || pending || busy || !!error || !data || data.state === "unverified"
  const { confirm, dialog } = useActionConfirmation(JSON.stringify([data, address, port]), !disabled)
  const editable = !localControlsOnly && (data?.state === "not-configured" || (data?.state === "stopped" && data.autostart === false))
  const validPort = /^\d{4,5}$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535
  const dirty = data?.state === "not-configured" || (data !== null &&
    (address !== data.address || Number(port) !== data.port))
  const portConflict = data?.state === "stopped" && data.listener === "open"
  const portUnverified = data?.state === "stopped" && data.listener === "unverified"
  const canSave = editable && dirty && data?.installed && data.hostKeyAvailable && data.addresses.includes(address) && validPort
  const runtimeReady = !!data?.installed && data.keysAvailable && data.hostKeyAvailable && !!data.address && data.addresses.includes(data.address)
  const canStart = data?.state === "stopped" && !dirty && data.listener === "closed" && runtimeReady
  const canRestart = data?.state === "running" && runtimeReady
  const canEnable = canRestart && data?.listener === "open"
  async function perform(name: Operation, content?: string) {
    if (disabled || operationLock.current || (name === "save" && !canSave) || (name === "start" && !canStart) ||
      (name === "restart" && !canRestart) || (name === "enable" && !canEnable)) return
    const removedKey = name === "key-remove" ? data?.managedKeys?.find(item => item.fingerprint === content) : undefined
    const descriptions: Record<Operation, string> = {
      save: "Save a separate PocketHost SSH configuration? Existing services and keys remain unchanged. The server stays stopped.",
      start: "Start the dedicated private-LAN SSH server with the selected authorized keys? Password login is disabled.",
      stop: "Stop the dedicated PocketHost SSH server? Active SSH sessions may disconnect.",
      restart: "Restart the dedicated PocketHost SSH server? Active sessions may disconnect.",
      enable: "Enable autostart for the dedicated SSH server?",
      disable: "Disable autostart? The dedicated service may stop.",
      "key-add": "Authorize this public key in the PocketHost-only key set? It will permit SSH access when that set is active.",
      "key-remove": "Remove " + (removedKey?.label ? removedKey.label + " (" + content + ")" : content ?? "this public key") + " from PocketHost? It can no longer be used for new logins with the PocketHost list. Termux keys and existing sessions are unchanged.",
      "key-mode": content === "managed" ? "Use only PocketHost keys? Existing Termux keys will no longer authorize this SSH server." : "Use existing Termux keys again? PocketHost keys remain saved but inactive.",
    }
    if (!await confirm({ title: name === "key-add" ? "Add public key" : name === "key-remove" ? "Remove public key" :
      name === "key-mode" ? "Change key set" : name === "save" ? "Save SSH configuration" : name + " SSH",
      description: descriptions[name], confirmLabel: name === "save" ? "Save" : name === "start" ? "Start" : "Confirm" })) return
    if (operationLock.current) return
    operationLock.current = true; setBusy(true); setError("")
    try {
      update(schema.parse(await action<unknown>({ action: "ssh-server", name,
        ...(name === "save" ? { content: JSON.stringify({ address, port: Number(port) }) } : content !== undefined ? { content } : {}) })))
      if (name === "key-add") setPublicKey("")
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : ""
      if (name === "start" && (reason === "SSH port already in use" || reason === "SSH port availability unverified")) {
        // The preflight refused before issuing a lifecycle operation.
        setData(previous => previous?.state === "stopped" ? { ...previous,
          listener: reason === "SSH port already in use" ? "open" : "unverified" } : previous)
      } else if ((name === "start" || name === "restart") && reason === "SSH listener did not open") {
        setError("SSH process is running, but the port did not open. Refresh before retrying.")
      } else if (name === "enable" && reason === "SSH listener did not open") {
        setError("Autostart was not enabled: SSH is not reachable. Refresh before retrying.")
      } else if (name.startsWith("key-")) {
        setError("Key operation unconfirmed. Check the key and refresh before retrying.")
      } else setError("SSH operation unconfirmed. Refresh before retrying.")
    }
    finally { operationLock.current = false; setBusy(false) }
  }
  const runningStatus = data?.listener === "closed" ? "Running without a listener" :
    data?.listener === "unverified" ? "Running, listener not verified" : "Running"
  const listenerText = data?.listener === "open" ? "TCP reachable" : data?.listener === "closed" ? "Closed" : "Not verified"
  const command = !localControlsOnly && !error && data?.state === "running" && data.listener === "open" && data.address &&
    data.addresses.includes(data.address) && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(data.address) &&
    /^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$/.test(data.username) && data.port >= 1024 && data.port <= 65535
    ? "ssh -p " + data.port + " " + data.username + "@" + data.address : ""
  const activeKeyMode = data?.keyMode
  return <div className="grid items-start gap-4 xl:grid-cols-2">
    {!localControlsOnly && data && activeKeyMode && <SshConnectionGuide keyMode={activeKeyMode} command={command}
      status={data.address ? runningStatusForGuide(data.state, runningStatus) + " · Port " + data.port : undefined}
      start={data.state === "stopped" && <Button disabled={disabled || !canStart} onClick={() => void perform("start")}>Start SSH</Button>}>
      {showSetup => <SshKeyLookup key={JSON.stringify([data.keyMode, data.managedKeys, refreshToken])} keyMode={activeKeyMode}
        disabled={disabled} removable={data.managedKeys && data.managedKeys.length > 1 ? data.managedKeys.map(key => key.fingerprint) : []}
        onRemove={fingerprint => perform("key-remove", fingerprint)}
        onAdd={data.keyMode === "shared" ? showSetup : () => {
          document.getElementById("ssh-public-key")?.focus()
        }} />}
    </SshConnectionGuide>}
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle><h2>SSH Server</h2></CardTitle>
        <CardDescription>Managed by PocketHost. Other SSH processes are not shown here.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <RefreshStatus pageRead pending={pending || busy} error={!!error || (data?.state === "running" && data.listener === "closed")}>
          {error || (data?.state === "not-configured" ? "Not configured" : data?.state === "running" ? runningStatus :
            data?.state === "stopped" ? "Stopped" : data ? "Ownership unverified" : "Reading SSH status…")}
        </RefreshStatus>
        {localControlsOnly && <p className="text-sm text-muted-foreground">Read-only over the Internet. Open PocketHost on Wi-Fi → Services → SSH to manage the server or connect a computer.</p>}
        {data?.state === "running" && data.listener !== "open" && <p className="text-sm text-muted-foreground">
          {data.listener === "closed" ? "The SSH process is running, but connections are refused." : "SSH reachability could not be verified."} {localControlsOnly ? "Check or restart the dedicated server from the local panel." : canRestart ? "Restart SSH once, then check the listener. Autostart requires a reachable server." : "Stop SSH and check its LAN address, OpenSSH and active keys before starting again."}
        </p>}
        {!data && pending && <ContentLoading rows={2} />}
        {data && <>
          {!localControlsOnly && <div className="flex flex-wrap gap-2">
            {data.state === "running" && <>
              <Button variant="outline" disabled={disabled} onClick={() => void perform("stop")}>Stop SSH</Button>
              <Button variant="outline" disabled={disabled || !canRestart} onClick={() => void perform("restart")}>Restart SSH</Button>
            </>}
            {data.state === "stopped" && !data.keyMode && <Button disabled={disabled || !canStart} onClick={() => void perform("start")}>Start SSH</Button>}
            {(data.state === "running" || (data.state === "stopped" && data.autostart === true)) && data.autostart !== null &&
              <Button variant="outline" disabled={disabled || (!data.autostart && !canEnable)} onClick={() => void perform(data.autostart ? "disable" : "enable")}>{data.autostart ? "Disable autostart" : "Enable autostart"}</Button>}
          </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            {editable ? <>
              <div className="space-y-2"><label htmlFor="ssh-listen">Listen address</label>
                <Select value={address || null} disabled={disabled} onValueChange={v => setAddress(v ?? "")}>
                  <SelectTrigger id="ssh-listen" className="w-full"><SelectValue placeholder="Select private LAN address" /></SelectTrigger>
                  <SelectContent>{[...new Set([...data.addresses, ...(data.address ? [data.address] : [])])].map(value =>
                    <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><label htmlFor="ssh-port">Port</label>
                <Input id="ssh-port" inputMode="numeric" value={port} disabled={disabled} onChange={event => setPort(event.target.value)} />
              </div>
            </> : <>
              <div><p className="text-xs text-muted-foreground">Listen address</p><p>{data.address ?? "—"}</p></div>
              <div><p className="text-xs text-muted-foreground">Port</p><p>{data.port}</p></div>
            </>}
            <div><p className="text-xs text-muted-foreground">Autostart</p><p>{data.autostart === null ? "—" : data.autostart ? "Enabled" : "Disabled"}</p></div>
            {data.state === "running" && <div><p className="text-xs text-muted-foreground">Listener</p><p>{listenerText}</p></div>}
          </div>
          {!localControlsOnly && !editable && data.state !== "unverified" &&
            <p className="text-muted-foreground">{data.state === "running"
              ? data.autostart ? "To change the port or address, stop SSH and turn off autostart." : "To change the port or address, stop SSH first."
              : "Turn off autostart to edit the port or address."}</p>}
          {!data.installed && <p>Install OpenSSH in Termux → Packages.</p>}
          {data.installed && !data.hostKeyAvailable && <p>OpenSSH host key is missing or unsafe.</p>}
          {portConflict && <p role="alert" className="text-sm text-destructive">Port {data.port} already in use by another listener. Select a different port and save.</p>}
          {portUnverified && <p className="text-xs text-muted-foreground">Port {data.port} availability could not be verified. Select a different port or refresh.</p>}
          {data.address && !data.addresses.includes(data.address) && <p>The configured LAN address is no longer assigned to this device.</p>}
          {editable && <Button disabled={disabled || !canSave} onClick={() => void perform("save")}>Save configuration</Button>}
        </>}
      </CardContent>
    </Card>
    {data?.keyMode && <Card className="min-w-0">
      <CardHeader><CardTitle><h2>Public keys</h2></CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p>{data.keyMode === "managed" ? "PocketHost key set active" : "Existing Termux keys active"}</p>
            <p className="text-xs text-muted-foreground">{data.keysAvailable ? "SSH keys only" : "Authorized keys missing or unsafe"}</p>
            {data.keyMode === "managed" && data.managedKeys?.length === 1 &&
              <p className="text-xs text-muted-foreground">Add a replacement before removing the last active key.</p>}</div>
          {data.managedKeys !== null && <span className="text-xs text-muted-foreground">{data.managedKeys.length} / 20 PocketHost keys</span>}
        </div>
        {data.managedKeys === null ? <p>Key storage unavailable.</p> : <>
          {data.managedKeys.length > 0 && <div className="space-y-2">
            {data.managedKeys.map(key => <div key={key.fingerprint} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
              <div className="min-w-0"><p className="break-all">{key.label || key.type}</p><p className="break-all text-xs text-muted-foreground">{key.fingerprint}</p></div>
              {!localControlsOnly && <Button variant="outline" disabled={disabled || (data.keyMode === "managed" && data.managedKeys?.length === 1)} onClick={() => void perform("key-remove", key.fingerprint)}>Remove</Button>}
            </div>)}
          </div>}
          {!localControlsOnly && <><div className="space-y-2">
            {data.keyMode === "shared" && <p className="text-muted-foreground">Keys added here are saved but won’t work while Termux keys are active.</p>}
            <label htmlFor="ssh-public-key">Ed25519 public key</label>
            <div className="flex flex-wrap gap-2">
              <Input id="ssh-public-key" className="min-w-0 flex-1" placeholder="ssh-ed25519 AAAA… label" value={publicKey} maxLength={500}
                disabled={disabled || data.managedKeys.length >= 20} onChange={event => setPublicKey(event.target.value)} />
              <Button variant="outline" disabled={disabled || !publicKey.trim().startsWith("ssh-ed25519 ") || data.managedKeys.length >= 20}
                onClick={() => void perform("key-add", publicKey.trim())}>Add key</Button>
            </div>
          </div>
          <div className="space-y-2 border-t pt-3">
            <Button variant="outline" disabled={disabled || !editable || dirty || (data.keyMode === "shared" && data.managedKeys.length === 0)}
              onClick={() => void perform("key-mode", data.keyMode === "shared" ? "managed" : "shared")}>
              {data.keyMode === "shared" ? "Use PocketHost keys" : "Use Termux keys"}
            </Button>
            {!editable ? <p className="text-xs text-muted-foreground">Stop SSH and disable autostart to switch.</p> :
              data.keyMode === "shared" && data.managedKeys.length === 0 ? <p className="text-xs text-muted-foreground">Add a public key to switch.</p> : null}
          </div></>}
        </>}
      </CardContent>
    </Card>}
    {dialog}
  </div>
}
