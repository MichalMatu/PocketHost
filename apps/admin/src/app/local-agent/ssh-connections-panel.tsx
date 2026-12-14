import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { pageActionClass } from "@/components/layouts/standard-page-layout"
import { z } from "zod"

const api = "/api/v1/termux-admin"
const connectionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(48),
  host: z.string().min(1).max(253),
  username: z.string().min(1).max(32),
  port: z.number().int().min(1).max(65535),
}).strict()
const responseSchema = z.object({
  connections: z.array(connectionSchema).max(24),
  activeSession: z.string().nullable(),
  terminal: z.object({
    running: z.boolean(),
    url: z.literal("/terminal/").nullable(),
  }).refine(value => value.running || value.url === null),
})
type ResponseData = z.infer<typeof responseSchema>

export function SSHConnectionsPanel({ refreshToken = 0, detected, detectionError = false, onInstall }: {
  refreshToken?: number; detected?: boolean; detectionError?: boolean; onInstall?: () => void
}) {
  const fieldId = React.useId()
  const [data, setData] = React.useState<ResponseData | null>(null)
  const [selected, setSelected] = React.useState("")
  const [name, setName] = React.useState("")
  const [host, setHost] = React.useState("")
  const [username, setUsername] = React.useState("")
  const [port, setPort] = React.useState("22")
  const [busy, setBusy] = React.useState(false)
  const registerRead = usePageReadRegistration()
  const [error, setError] = React.useState("")

  const read = React.useCallback(async () => {
    const res = await fetch(api + "?mode=ssh-connections", {
      credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) throw Error("Cannot read SSH profiles")
    const value = responseSchema.parse(await res.json() as unknown)
    setData(value)
    return value
  }, [])

  React.useEffect(() => {
    let active = true
    let reading = false
    const update = async () => {
      if (reading || !active) return
      reading = true
      try {
        const res = await fetch(api + "?mode=ssh-connections", {
          credentials: "same-origin", cache: "no-store",
          signal: AbortSignal.timeout(10000),
        })
        if (!res.ok) throw Error("Cannot read SSH profiles")
        const next = responseSchema.parse(await res.json() as unknown)
        if (active) { setData(next); setError("") }
      } catch {
        if (active) setError("SSH connection state unavailable.")
      } finally { reading = false }
    }
    const finish = !busy ? registerRead?.() : undefined
    void update().finally(() => finish?.())
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !busy) void update()
    }, 5000)
    return () => { active = false; window.clearInterval(timer); finish?.() }
  }, [busy, refreshToken, registerRead])

  const choose = (id: string) => {
    setSelected(id)
    const p = data?.connections.find(item => item.id === id)
    setName(p?.name ?? ""); setHost(p?.host ?? "")
    setUsername(p?.username ?? ""); setPort(p ? String(p.port) : "22")
  }
  const post = async (body: Record<string, string>) => {
    const res = await fetch(api, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw Error("SSH operation not confirmed")
    return res.json() as Promise<unknown>
  }
  const selectedProfile = data?.connections.find(item => item.id === selected)
  const activeProfile = data?.connections.find(item => item.id === data.activeSession)
  const confirmation = useActionConfirmation(
    JSON.stringify([refreshToken, detected, selected, selectedProfile, data?.activeSession, activeProfile, data?.terminal]),
    !busy && Boolean(data) && !error,
  )
  const run = async (task: "save" | "delete" | "connect" | "disconnect" | "local") => {
    if (busy || !data || error) return
    if (task === "local" && (detected !== true || data.terminal.running || !await confirmation.confirm({
      title: "Start terminal",
      description: "Open an interactive Termux shell for this trusted LAN session? Commands have your Termux user\'s permissions.",
      confirmLabel: "Start terminal",
    }))) return
    if (task === "connect" && (!selectedProfile || data.terminal.running)) return
    if (task === "delete" && (!selectedProfile || !await confirmation.confirm({
      title: "Delete SSH connection",
      description: "Delete saved SSH connection " + selectedProfile.name + " (" +
        selectedProfile.username + "@" + selectedProfile.host + ":" + selectedProfile.port + ")?",
      confirmLabel: "Delete",
      destructive: true,
    }))) return
    if (task === "disconnect" && (!data.terminal.running || !await confirmation.confirm({
      title: "Disconnect terminal",
      description: activeProfile ? "Disconnect the interactive terminal for " + activeProfile.name + "?" :
        "Disconnect the active interactive terminal?",
      confirmLabel: "Disconnect",
    }))) return
    setBusy(true)
    try {
      if (task === "save") {
        const profile = {name, host, username, port: Number(port)}
        await post({action: "ssh-profile", name: selected ? "update" : "add",
          ...(selected ? {path: selected} : {}), content: JSON.stringify(profile)})
      } else if (task === "delete") {
        await post({action: "ssh-profile", name: "delete", path: selected})
        choose("")
      } else if (task === "local") {
        await post({action: "terminal", name: "start"})
      } else if (task === "connect") {
        await post({action: "ssh-profile", name: "connect", path: selected})
      } else {
        await post({action: "terminal", name: "stop"})
      }
      await read()
      setError("")
    } catch {
      setError("Operation not confirmed. Refresh before retrying.")
    } finally { setBusy(false) }
  }

  const activeName = data?.connections.find(x => x.id === data.activeSession)?.name
  return <Card>
    <CardHeader>
      <CardTitle><h2>Terminal session</h2></CardTitle>
      <CardAction><Badge variant="outline">{data?.terminal.running ? data.terminal.url ? "Terminal active" : "Terminal unavailable" : data && !error ? "Disconnected" : "Unverified"}</Badge></CardAction>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      {detectionError && <p role="alert" className="text-sm text-destructive">Terminal availability could not be checked. Refresh to retry.</p>}
      <div className="flex flex-wrap gap-2">
        {data?.terminal.running ? <Button variant="outline" className={pageActionClass} disabled={busy || !!error}
          onClick={() => void run("disconnect")}>Disconnect terminal</Button> : detected === false && !detectionError && data && !error
          ? <Button disabled={!onInstall} onClick={onInstall}>Install ttyd</Button>
          : <Button disabled={busy || !data || !!error || detected !== true} onClick={() => void run("local")}>Open local shell</Button>}
      </div>
      {data?.terminal.running && <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          {data.activeSession ? "SSH session: " + (activeName ?? data.activeSession) :
            "A local Termux terminal session is already active."}
        </p>
        {data.terminal.url === "/terminal/" ? <iframe title="PocketHost SSH interactive terminal" src="/terminal/"
          className="h-[500px] w-full rounded-md border bg-black" loading="eager"
          referrerPolicy="same-origin" /> : <p>Terminal listener unavailable. Refresh or disconnect the session.</p>}
      </div>}
      <h3 className="font-medium">SSH connections</h3>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={fieldId + "-profile"}>Saved profile</FieldLabel>
          <select id={fieldId + "-profile"} className="flex h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
            value={selected} onChange={e => choose(e.target.value)}>
            <option value="">New connection</option>
            {data?.connections.map(item =>
              <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId + "-name"}>Connection name</FieldLabel>
          <Input id={fieldId + "-name"} value={name} maxLength={48} onChange={e => setName(e.target.value)} placeholder="MacBook LAN" />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId + "-host"}>Host / IP</FieldLabel>
          <Input id={fieldId + "-host"} value={host} maxLength={253} onChange={e => setHost(e.target.value)} placeholder="192.168.0.14" />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId + "-user"}>SSH user</FieldLabel>
          <Input id={fieldId + "-user"} value={username} maxLength={32} onChange={e => setUsername(e.target.value)} placeholder="SSH username" />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId + "-port"}>Port</FieldLabel>
          <Input id={fieldId + "-port"} value={port} inputMode="numeric" onChange={e => setPort(e.target.value)} placeholder="22" />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button className={pageActionClass} disabled={busy || !data || !!error || !name.trim() || !host.trim() || !username.trim()}
          onClick={() => void run("save")}>{selected ? "Save changes" : "Add connection"}</Button>
        {selected && <>
          <Button variant="outline" className={pageActionClass} disabled={busy || !!error || !!data?.terminal.running}
            onClick={() => void run("connect")}>Connect</Button>
          <Button variant="outline" className={pageActionClass} disabled={busy || !!error}
            onClick={() => void run("delete")}>Delete</Button>
        </>}
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {confirmation.dialog}
    </CardContent>
  </Card>
}
