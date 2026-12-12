import * as React from "react"
import { z } from "zod"
import { api, requestJson } from "../projects/node-project-client"
import { request as pythonRequest } from "../projects/python/python-project-client"

export type PublicationKind = "site" | "node" | "python"

const fields = z.object({
  siteId: z.string().regex(/^site-[a-f0-9]{32}$/),
  state: z.enum(["stopped", "starting", "url-assigned", "stopping", "failed", "unknown"]),
  url: z.string().regex(/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/).nullable(),
  reason: z.string().max(80).nullable(),
}).strict()
type PublicationFields = z.infer<typeof fields>
const validUrlState = (item: PublicationFields) =>
  (item.state === "url-assigned") === (item.url !== null) && item.url !== "https://api.trycloudflare.com"
const siteSchema = z.object({ publication: fields.refine(validUrlState) }).strict()
const nodeFields = fields.extend({ siteId: z.string().regex(/^node-[a-f0-9]{32}$/) })
const nodeSchema = z.object({ publication: nodeFields.refine(validUrlState), enabled: z.boolean() }).strict()
const pythonFields = fields.extend({ siteId: z.string().regex(/^python-[a-f0-9]{32}$/) })
const pythonSchema = z.object({ publication: pythonFields.refine(validUrlState), enabled: z.boolean() }).strict()
const pythonOverviewSchema = z.object({ publications: z.array(pythonFields.refine(validUrlState)).max(8),
  limit: z.literal(8), enabled: z.boolean(),
}).strict().refine(value => new Set(value.publications.map(item => item.siteId)).size === value.publications.length)
const nodeOverviewSchema = z.object({ publications: z.array(nodeFields.refine(validUrlState)).max(8),
  limit: z.literal(8), enabled: z.boolean(),
}).strict().refine(value => new Set(value.publications.map(item => item.siteId)).size === value.publications.length)
const overviewSchema = z.object({
  publications: z.array(fields.extend({ siteName: z.string().max(60).nullable() }).refine(validUrlState)).max(8),
  limit: z.literal(8),
}).strict().refine(value =>
  new Set(value.publications.map(item => item.siteId)).size === value.publications.length,
)

export type StaticPublication = PublicationFields & { siteName?: string | null }
type Snapshot = { publications: StaticPublication[]; limit: number; enabled?: boolean }
export type NodePublicationRead = (url: string, method?: "POST", body?: unknown) => Promise<Record<string, unknown>>
type Action = "publish-public" | "unpublish-public"
const intervalMs = 1000
const deadlineMs = 75000

export const isActivePublication = (item: StaticPublication) =>
  item.state !== "stopped" && item.state !== "failed"
const isTransition = (item: StaticPublication) =>
  item.state === "starting" || item.state === "stopping" ||
  (item.state === "url-assigned" && item.reason === "public-https-checking")

export function useStaticPublications(siteId: string | undefined, refreshToken: number, visible: boolean,
  kind: PublicationKind = "site", nodeRead: NodePublicationRead = requestJson, pythonToken = "") {
  const [snapshot, setSnapshot] = React.useState<Snapshot | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [foregroundPending, setForegroundPending] = React.useState(false)
  const [action, setAction] = React.useState<Action | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const inFlight = React.useRef<{ controller: AbortController; polling: boolean } | null>(null)
  const deadline = React.useRef<number | null>(null)

  const read = React.useCallback(async (nextAction?: Action, polling = false) => {
    if (nextAction && !siteId) return
    if (inFlight.current) {
      // A foreground request may supersede a silent GET, never another write.
      if (polling || !inFlight.current.polling) return
      inFlight.current.controller.abort()
    }
    const controller = new AbortController()
    inFlight.current = { controller, polling }
    const current = () => inFlight.current?.controller === controller
    setBusy(true)
    setForegroundPending(!polling && !nextAction)
    setAction(nextAction ?? null)
    if (!polling) setError(null)
    try {
      const route = siteId ? siteId + "/" + (nextAction ?? "publication") : "publications"
      if (kind !== "site") {
        const endpoint = "/" + (siteId ? route : "publication")
        const body = nextAction ? { approved: true } : undefined
        const data = kind === "node"
          ? await nodeRead(api + endpoint, nextAction ? "POST" : undefined, body)
          : await pythonRequest(endpoint, pythonToken, body)
        if (!current()) return
        if (siteId) {
          const parsed = (kind === "node" ? nodeSchema : pythonSchema).parse(data)
          if (parsed.publication.siteId !== siteId) throw new Error("mismatched publication")
          setSnapshot({ publications: [parsed.publication], limit: 8, enabled: parsed.enabled })
        } else setSnapshot((kind === "node" ? nodeOverviewSchema : pythonOverviewSchema).parse(data))
        return
      }
      const response = await fetch("/api/v1/sites/" + route, {
        method: nextAction ? "POST" : "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(nextAction ? 25000 : 10000)]),
        ...(nextAction ? { headers: { "X-PocketHost-Intent": "public-static" } } : {}),
      })
      if (!response.ok) throw new Error("unavailable")
      const data: unknown = await response.json()
      if (!current()) return
      if (siteId) {
        const item = siteSchema.parse(data).publication
        if (item.siteId !== siteId) throw new Error("mismatched publication")
        setSnapshot({ publications: [item], limit: 8 })
      } else {
        setSnapshot(overviewSchema.parse(data))
      }
    } catch {
      if (current()) setError(kind !== "site" && !siteId ?
        (kind === "node" ? "Node" : "Python") + " publication inventory unavailable. Check owner access in Applications." :
        "Publication state unavailable. Refresh before another action.")
    } finally {
      if (current()) {
        inFlight.current = null
        setBusy(false)
        setForegroundPending(false)
        setAction(null)
      }
    }
  }, [siteId, kind, nodeRead, pythonToken])

  React.useEffect(() => {
    let current = true
    if (visible) void Promise.resolve().then(() => {
      if (current) void read()
    })
    return () => { current = false }
  }, [read, refreshToken, visible])

  const transitioning = snapshot?.publications.some(isTransition) ?? false
  React.useEffect(() => {
    if (!visible || !transitioning || error) {
      deadline.current = null
      return
    }
    if (deadline.current === null) deadline.current = Date.now() + deadlineMs
    if (busy) return
    const remaining = deadline.current - Date.now()
    if (remaining <= 0) {
      setError("Publication status not confirmed. Refresh to check again.")
      return
    }
    const timer = window.setTimeout(() => {
      if (deadline.current !== null && Date.now() >= deadline.current) {
        setError("Publication status not confirmed. Refresh to check again.")
      } else {
        void read(undefined, true)
      }
    }, Math.min(intervalMs, remaining))
    return () => window.clearTimeout(timer)
  }, [snapshot, transitioning, visible, busy, error, read])

  return { snapshot, foregroundPending, action, error, read }
}
