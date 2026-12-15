import * as React from "react"
import { z } from "zod"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useActionConfirmation } from "@/components/action-confirmation"
import { action } from "./admin-actions-api"

const message = z.object({ sequence: z.number().int().positive(), time: z.string(), topic: z.string().max(512),
  payload: z.string().max(2048), qos: z.union([z.literal(0), z.literal(1), z.literal(2)]), retain: z.boolean(), truncated: z.boolean() }).strict()
const targetSchema = z.object({ host: z.string(), port: z.number().int().min(1024).max(65535) }).strict()
const snapshot = z.object({ version: z.literal(1), id: z.string().regex(/^[a-f0-9]{32}$/), filter: z.string(),
  state: z.enum(["listening", "stopping", "closed", "failed"]), messages: z.array(message).max(100), dropped: z.number().int().nonnegative(), target: targetSchema.optional() }).strict()
type Snapshot = z.infer<typeof snapshot>
const publication = z.object({ version: z.literal(1), published: z.literal(true), topic: z.string(),
  qos: z.union([z.literal(0), z.literal(1), z.literal(2)]), retain: z.boolean(), target: targetSchema.optional() }).strict()
const request = (name: string, body: object) => action<unknown>({ action: "mqtt-explorer", name, content: JSON.stringify(body) })

export function MqttExplorerPanel({ available }: { available: boolean }) {
  const [broker, setBroker] = React.useState<"local" | "external">("local")
  const [host, setHost] = React.useState("")
  const [port, setPort] = React.useState("1883")
  const [filter, setFilter] = React.useState("#")
  const [subQos, setSubQos] = React.useState("0")
  const [topic, setTopic] = React.useState("")
  const [payload, setPayload] = React.useState("")
  const [pubQos, setPubQos] = React.useState("0")
  const [retain, setRetain] = React.useState(false)
  const [data, setData] = React.useState<Snapshot | null>(null)
  const [paused, setPaused] = React.useState(false)
  const [frozen, setFrozen] = React.useState<Snapshot | null>(null)
  const [cutoff, setCutoff] = React.useState(0)
  const [search, setSearch] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [feedback, setFeedback] = React.useState("")
  const lock = React.useRef(false)
  const sessionId = data?.id
  const active = data?.state === "listening" || data?.state === "stopping"
  const ip = host.trim()
  const octets = ip.split(".")
  const [a = -1, b = -1, , d = -1] = octets.map(Number)
  const privateHost = octets.length === 4 && octets.every(n => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255) &&
    (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) && d !== 0 && d !== 255
  const externalReady = privateHost && /^\d+$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535
  const target = broker === "external" && externalReady ? { host: ip, port: Number(port) } : undefined
  const eligible = broker === "local" ? available : externalReady
  const endpointLabel = broker === "local" ? "127.0.0.1:1883" : target ? target.host + ":" + target.port : "External broker"
  const { confirm, dialog } = useActionConfirmation(JSON.stringify([broker, host, port, topic, payload, pubQos, retain]), eligible && !busy && !!topic.trim())
  const sameTarget = (observed?: z.infer<typeof targetSchema>, expected = target) =>
    observed?.host === expected?.host && observed?.port === expected?.port
  function resetTarget() {
    setData(null); setFrozen(null); setPaused(false); setCutoff(0); setSearch(""); setFeedback("")
    setTopic(""); setPayload(""); setRetain(false)
  }
  React.useEffect(() => {
    if (!sessionId || !active) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const response = await fetch("/api/v1/termux-admin?mode=mqtt-explorer&name=" + encodeURIComponent(sessionId),
          { credentials: "same-origin", cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
        if (!response.ok) throw Error("unavailable")
        const next = snapshot.parse(await response.json())
        if (!controller.signal.aborted && next.id === sessionId && sameTarget(next.target, data?.target)) {
          setData(previous => previous?.id === sessionId && previous.state !== "closed" ? next : previous)
          if (next.state === "listening" || next.state === "stopping") timer = setTimeout(() => void poll(), 1000)
        } else if (!controller.signal.aborted) throw Error("Subscription identity changed")
      } catch {
        if (!controller.signal.aborted) {
          setFeedback("Subscription unavailable. Reconnect after it closes.")
          setData(previous => previous?.id === sessionId ? { ...previous, state: "failed" } : previous)
        }
      }
    }
    timer = setTimeout(() => void poll(), 1000)
    return () => { controller.abort(); if (timer) clearTimeout(timer) }
  }, [sessionId, active])
  async function subscribe() {
    if (!eligible || lock.current || active || !filter.trim()) return
    lock.current = true; setBusy(true); setFeedback("")
    try {
      const next = snapshot.parse(await request("subscribe", { filter: filter.trim(), qos: Number(subQos), ...(target ? { target } : {}) }))
      if (!sameTarget(next.target) || next.filter !== filter.trim()) throw Error("Subscription target unconfirmed")
      setData(next); setCutoff(0); setPaused(false); setFrozen(null)
    } catch { setFeedback("Subscription refused. Check the broker and topic filter.") }
    finally { lock.current = false; setBusy(false) }
  }
  async function stop() {
    if (!sessionId || lock.current || !active) return
    lock.current = true; setBusy(true); setFeedback("")
    try {
      const stopped = snapshot.parse(await request("stop", { id: sessionId }))
      if (stopped.id !== sessionId || !sameTarget(stopped.target, data?.target) || stopped.state === "listening") throw Error("Disconnect unconfirmed")
      setData(stopped)
    }
    catch { setFeedback("Subscription stop unconfirmed; it expires automatically.") }
    finally { lock.current = false; setBusy(false) }
  }
  async function publish() {
    if (!eligible || lock.current || !topic.trim()) return
    if (retain && !await confirm({ title: "Publish retained message", description: endpointLabel + ": the broker will retain this payload for future subscribers. An empty retained payload clears the retained message.", confirmLabel: "Publish retained" })) return
    if (lock.current) return
    lock.current = true; setBusy(true); setFeedback("")
    try {
      const sent = publication.parse(await request("publish", { topic: topic.trim(), payload, qos: Number(pubQos), retain, ...(target ? { target } : {}) }))
      if (!sameTarget(sent.target) || sent.topic !== topic.trim() || sent.qos !== Number(pubQos) || sent.retain !== retain) throw Error("unconfirmed")
      setFeedback(sent.qos === 0 ? "Sent · QoS 0 (delivery not acknowledged)" : "Published · broker acknowledged")
    } catch { setFeedback("Publish refused or unconfirmed. Check the broker before retrying.") }
    finally { lock.current = false; setBusy(false) }
  }
  const visible = paused ? frozen : data
  const messages = (visible?.messages ?? []).filter(m => m.sequence > cutoff && (!search || m.topic.toLowerCase().includes(search.toLowerCase()) || m.payload.toLowerCase().includes(search.toLowerCase())))
  const topics = [...new Set(messages.map(m => m.topic))].slice(0, 20)
  const quality = (value: string, change: (v: string) => void, id: string, disabled = busy) => <Select value={value} onValueChange={v => { if (v !== null) change(v) }} disabled={disabled}>
    <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{["0","1","2"].map(q => <SelectItem key={q} value={q}>QoS {q}</SelectItem>)}</SelectContent>
  </Select>
  return <Card>
    <CardHeader><CardTitle><h2>MQTT Explorer</h2></CardTitle></CardHeader>
    <CardContent className="space-y-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-2">
          <p className="font-medium">Broker</p>
          <div role="group" aria-label="Broker" className="flex flex-wrap gap-2">
            {(["local", "external"] as const).map(mode => <Button key={mode} type="button"
              variant={broker === mode ? "default" : "outline"} aria-pressed={broker === mode} disabled={busy || active}
              onClick={() => { if (broker !== mode) { resetTarget(); setBroker(mode) } }}>
              {mode === "local" ? "Local broker" : "External broker"}
            </Button>)}
          </div>
        </div>
        {broker === "external" && <>
          <div className="space-y-2"><label htmlFor="mqtt-host">Broker IPv4</label><Input id="mqtt-host" placeholder="192.168.0.100" maxLength={15} value={host} disabled={busy || active} onChange={e => { resetTarget(); setHost(e.target.value) }} /></div>
          <div className="space-y-2"><label htmlFor="mqtt-port">Broker port</label><Input id="mqtt-port" inputMode="numeric" maxLength={5} value={port} disabled={busy || active} onChange={e => { resetTarget(); setPort(e.target.value) }} /></div>
        </>}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="min-w-0 space-y-3">
          <h3 className="font-medium">Subscribe</h3>
          <div className="space-y-2"><label htmlFor="mqtt-filter">Topic filter</label>
            <Input id="mqtt-filter" value={filter} maxLength={256} disabled={busy || active} onChange={e => setFilter(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            {quality(subQos, setSubQos, "mqtt-sub-qos", busy || active)}
            {active ? <Button variant="outline" disabled={busy || data?.state === "stopping"} onClick={() => void stop()}>Disconnect</Button> :
              <Button disabled={!eligible || busy || !filter.trim()} onClick={() => void subscribe()}>Subscribe</Button>}
          </div>
          <p className="text-xs text-muted-foreground">{data?.state === "listening" ? (data.messages.length ? "Receiving" : "Waiting for messages") : data?.state === "stopping" ? "Disconnecting…" : data?.state === "failed" ? "Disconnected · check broker" : "Disconnected"} · {endpointLabel}</p>
          {topics.length > 0 && <div className="space-y-1"><h4 className="font-medium">Topics</h4>
            {topics.map(t => <Button key={t} variant="ghost" className="max-w-full justify-start" onClick={() => setSearch(t)}><span className="truncate">{t}</span></Button>)}
          </div>}
        </section>
        <section className="min-w-0 space-y-3">
          <h3 className="font-medium">Publish</h3>
          <div className="space-y-2"><label htmlFor="mqtt-topic">Topic</label><Input id="mqtt-topic" placeholder="devices/demo/command" value={topic} maxLength={256} disabled={busy} onChange={e => setTopic(e.target.value)} /></div>
          <div className="space-y-2"><label htmlFor="mqtt-payload">Payload</label><Textarea id="mqtt-payload" rows={3} value={payload} maxLength={4096} disabled={busy} onChange={e => setPayload(e.target.value)} /></div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-24">{quality(pubQos, setPubQos, "mqtt-pub-qos")}</div>
            <Button variant="outline" aria-pressed={retain} disabled={busy} onClick={() => setRetain(value => !value)}>Retain: {retain ? "On" : "Off"}</Button>
            <Button className="ml-auto" disabled={!eligible || busy || !topic.trim()} onClick={() => void publish()}>Publish</Button>
          </div>
        </section>
      </div>
      {broker === "local" && !available && !active && <p className="text-xs text-muted-foreground">Start the broker to subscribe or publish.</p>}
      {broker === "external" && !externalReady && <p className="text-xs text-muted-foreground">Enter a private LAN IPv4 address and port (1024–65535).</p>}
      {feedback && <p role="status" className="text-muted-foreground">{feedback}</p>}
      <section className="space-y-2 border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Live messages</h3>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Filter MQTT messages" placeholder="Filter messages" className="w-40" value={search} onChange={e => setSearch(e.target.value)} />
            <Button variant="outline" disabled={!data} onClick={() => { if (!paused) setFrozen(data); setPaused(!paused) }}>{paused ? "Resume" : "Pause"}</Button>
            <Button variant="outline" disabled={!data} onClick={() => setCutoff((visible?.messages ?? []).at(-1)?.sequence ?? cutoff)}>Clear</Button>
          </div>
        </div>
        <div className="max-h-80 overflow-auto rounded-md border">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b text-muted-foreground"><th className="p-2">Time</th><th className="p-2">Topic</th><th className="p-2">Payload</th><th className="p-2">QoS</th></tr></thead>
            <tbody>{messages.map(m => <tr key={m.sequence} className="border-b last:border-b-0"><td className="whitespace-nowrap p-2 align-top">{new Date(m.time).toLocaleTimeString()}</td><td className="break-all p-2 align-top">{m.topic}</td><td className="whitespace-pre-wrap break-all p-2 align-top">{m.payload}{m.truncated && " …"}</td><td className="whitespace-nowrap p-2 align-top">{m.qos}{m.retain ? " · R" : ""}</td></tr>)}</tbody>
          </table>
          {messages.length === 0 && <p className="p-3 text-xs text-muted-foreground">No messages.</p>}
        </div>
        <p className="text-xs text-muted-foreground">{messages.length} messages shown · last 100 received{visible?.dropped ? " · " + visible.dropped + " dropped" : ""}</p>
      </section>
      {dialog}
    </CardContent>
  </Card>
}
