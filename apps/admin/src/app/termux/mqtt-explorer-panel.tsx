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
  const [topicFilter, setTopicFilter] = React.useState("")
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
    setData(null); setFrozen(null); setPaused(false); setCutoff(0); setSearch(""); setTopicFilter(""); setFeedback("")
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
      setData(next); setCutoff(0); setPaused(false); setFrozen(null); setTopicFilter(""); setSearch("")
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
  const retained = (visible?.messages ?? []).filter(m => m.sequence > cutoff)
  const topics = [...new Set([...(topicFilter ? [topicFilter] : []), ...retained.slice().reverse().map(m => m.topic)])].slice(0, 20)
  const messages = retained.filter(m => (!topicFilter || m.topic === topicFilter) &&
    (!search || m.topic.toLowerCase().includes(search.toLowerCase()) || m.payload.toLowerCase().includes(search.toLowerCase()))).reverse()
  const status = data?.state === "listening" ? (data.messages.length ? "Receiving" : "Waiting for messages") :
    data?.state === "stopping" ? "Disconnecting…" : data?.state === "failed" ? "Disconnected · check broker" :
      broker === "local" && !available ? "Local broker offline" : "Disconnected"
  const quality = (value: string, change: (v: string) => void, label: string, disabled = busy) => <Select value={value} onValueChange={v => { if (v !== null) change(v) }} disabled={disabled}>
    <SelectTrigger aria-label={label} className="w-full"><SelectValue>QoS {value}</SelectValue></SelectTrigger>
    <SelectContent>{["0","1","2"].map(q => <SelectItem key={q} value={q}>QoS {q}</SelectItem>)}</SelectContent>
  </Select>
  return <Card size="sm" className="min-w-0 gap-3">
    <CardHeader className="flex flex-wrap items-center justify-between gap-2">
      <CardTitle><h2>MQTT Explorer</h2></CardTitle>
      <div role="group" aria-label="Broker" className="flex flex-wrap gap-2">
        {(["local", "external"] as const).map(mode => <Button key={mode} type="button"
          variant={broker === mode ? "default" : "outline"} aria-pressed={broker === mode} disabled={busy || active}
          onClick={() => { if (broker !== mode) { resetTarget(); setBroker(mode) } }}>
          {mode === "local" ? "Local broker" : "External broker"}
        </Button>)}
      </div>
    </CardHeader>
    <CardContent className="min-w-0 space-y-3 text-sm">
      {broker === "external" && <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="mqtt-host" className="text-xs text-muted-foreground">Broker IPv4</label>
        <Input id="mqtt-host" className="w-40" placeholder="192.168.0.100" maxLength={15} value={host} disabled={busy || active} onChange={e => { resetTarget(); setHost(e.target.value) }} />
        <label htmlFor="mqtt-port" className="text-xs text-muted-foreground">Broker port</label>
        <Input id="mqtt-port" className="w-24" inputMode="numeric" maxLength={5} value={port} disabled={busy || active} onChange={e => { resetTarget(); setPort(e.target.value) }} />
        {!externalReady && <span className="text-xs text-muted-foreground">Private IPv4 · port 1024–65535</span>}
      </div>}
      <div className="grid items-stretch gap-3 lg:grid-cols-2">
        <section aria-label="Subscribe" className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
          <h3 className="font-medium">Subscribe</h3>
          <div className="flex min-w-0 items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1"><label htmlFor="mqtt-filter" className="text-xs text-muted-foreground">Topic filter</label>
              <Input id="mqtt-filter" value={filter} maxLength={256} disabled={busy || active} onChange={e => setFilter(e.target.value)} />
            </div>
            <div className="w-24 shrink-0">{quality(subQos, setSubQos, "Subscribe QoS", busy || active)}</div>
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs text-muted-foreground">Received topics</h4>
              <span className="text-xs tabular-nums text-muted-foreground">{topics.length}</span>
            </div>
            <div role="group" aria-label="Received topics" tabIndex={0} className="flex h-16 min-w-0 flex-wrap content-start items-center gap-1 overflow-y-auto rounded-md border p-1">
              <Button className="min-h-9" variant={!topicFilter ? "secondary" : "ghost"} disabled={topics.length === 0} aria-pressed={!topicFilter} onClick={() => setTopicFilter("")}>All</Button>
              {topics.map(t => <Button key={t} variant={topicFilter === t ? "secondary" : "ghost"} aria-pressed={topicFilter === t} className="min-h-9 max-w-full" title={t} onClick={() => setTopicFilter(t)}><span className="truncate">{t}</span></Button>)}
            </div>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words text-xs text-muted-foreground" role="status">{status} · {endpointLabel}</p>
            {active ? <Button variant="outline" disabled={busy || data?.state === "stopping"} onClick={() => void stop()}>Disconnect</Button> :
              <Button disabled={!eligible || busy || !filter.trim()} onClick={() => void subscribe()}>Subscribe</Button>}
          </div>
        </section>
        <section aria-label="Publish" className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
          <h3 className="font-medium">Publish</h3>
          <div className="flex min-w-0 items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1"><label htmlFor="mqtt-topic" className="text-xs text-muted-foreground">Topic</label><Input id="mqtt-topic" placeholder="devices/demo/command" value={topic} maxLength={256} disabled={busy} onChange={e => setTopic(e.target.value)} /></div>
            <div className="w-24 shrink-0">{quality(pubQos, setPubQos, "Publish QoS")}</div>
          </div>
          <div className="space-y-1"><label htmlFor="mqtt-payload" className="text-xs text-muted-foreground">Payload</label><Textarea id="mqtt-payload" className="h-16 max-h-16 field-sizing-fixed resize-none overflow-y-auto" rows={2} value={payload} maxLength={4096} disabled={busy} onChange={e => setPayload(e.target.value)} /></div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" aria-pressed={retain} disabled={busy} onClick={() => setRetain(value => !value)}>Retain: {retain ? "On" : "Off"}</Button>
            <Button disabled={!eligible || busy || !topic.trim()} onClick={() => void publish()}>Publish</Button>
          </div>
        </section>
      </div>
      {feedback && <p role="status" className="break-words text-xs text-muted-foreground">{feedback}</p>}
      <section className="min-w-0 space-y-2 border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="font-medium">Live messages</h3>
            <span className="text-xs tabular-nums text-muted-foreground">{messages.length}/{retained.length} · last 100{visible?.dropped ? " · " + visible.dropped + " dropped" : ""}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Filter MQTT messages" placeholder="Filter messages" className="w-40" value={search} onChange={e => setSearch(e.target.value)} />
            <Button variant="outline" disabled={!data} onClick={() => { if (!paused) setFrozen(data); setPaused(!paused) }}>{paused ? "Resume" : "Pause"}</Button>
            <Button variant="outline" disabled={!data} onClick={() => { setCutoff((visible?.messages ?? []).at(-1)?.sequence ?? cutoff); setTopicFilter("") }}>Clear</Button>
          </div>
        </div>
        <div role="region" aria-label="MQTT message stream" tabIndex={0} className="h-48 min-w-0 overflow-auto rounded-md border xl:h-56">
          <table className="w-full min-w-96 table-fixed text-left text-xs">
            <thead className="sticky top-0 z-10 bg-card"><tr className="border-b text-muted-foreground"><th className="w-24 p-2">Time</th><th className="w-1/4 p-2">Topic</th><th className="p-2">Payload</th><th className="w-16 p-2">QoS</th></tr></thead>
            <tbody>{messages.map(m => <tr key={m.sequence} className="border-b last:border-b-0"><td className="whitespace-nowrap p-2 align-top">{new Date(m.time).toLocaleTimeString()}</td><td className="p-2 align-top"><div className="max-h-24 overflow-y-auto break-all">{m.topic}</div></td><td className="p-2 align-top"><div className="max-h-24 overflow-y-auto whitespace-pre-wrap break-all">{m.payload}{m.truncated && " …"}</div></td><td className="whitespace-nowrap p-2 align-top">{m.qos}{m.retain ? " · R" : ""}</td></tr>)}</tbody>
          </table>
          {messages.length === 0 && <p className="p-3 text-xs text-muted-foreground">{retained.length ? "No matching messages." : "No messages."}</p>}
        </div>
      </section>
      {dialog}
    </CardContent>
  </Card>
}
