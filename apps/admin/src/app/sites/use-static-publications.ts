import { HOSTING_INSTALLED_LIMIT } from "../../../../../src/shared/hosting-capacity.ts"
import * as React from "react"
import { z } from "zod"
import { api, requestJson } from "../projects/node-project-client"
import { request as pythonRequest } from "../projects/python/python-project-client"
import { NamedPublicationRefusal, namedPublicationRefusal } from "./named-publication-errors"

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
const namedFields = z.object({
  id: z.string().uuid(), kind: z.enum(["site", "node", "python"]),
  siteId: z.string().regex(/^(?:site|node|python)-[a-f0-9]{32}$/),
  mode: z.literal("named"), hostname: z.string().max(253).regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/),
  zoneId: z.string().regex(/^[a-f0-9]{32}$/), dnsRecordId: z.string().regex(/^[a-f0-9]{32}$/).nullable(),
  desired: z.enum(["published", "stopped"]), phase: z.enum(["preparing", "published", "removing", "unknown"]),
  url: z.string(), application: z.enum(["ready", "unavailable", "unverified"]),
  connector: z.enum(["running", "stopped", "unknown"]), https: z.enum(["unverified", "reachable", "unconfirmed"]),
}).strict().refine(value => value.url === "https://" + value.hostname && value.siteId.startsWith(value.kind + "-"))
const namedSchema = z.object({
  publications: z.array(namedFields).max(24), enabled: z.boolean(),
  tunnel: z.object({ id: z.string().uuid(), name: z.string().max(64), connector: z.enum(["running", "stopped", "unknown"]) }).strict().nullable(),
}).strict()
type NamedSnapshot = z.infer<typeof namedSchema>
const zonesSchema = z.object({ zones: z.array(z.object({ id: z.string().regex(/^[a-f0-9]{32}$/), name: z.string().max(253).regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/) }).strict()).max(400) }).strict()
type Zone = z.infer<typeof zonesSchema>["zones"][number]
const siteSchema = z.object({ publication: fields.refine(validUrlState), named: namedSchema.optional() }).strict()
const nodeFields = fields.extend({ siteId: z.string().regex(/^node-[a-f0-9]{32}$/) })
const nodeSchema = z.object({ publication: nodeFields.refine(validUrlState), enabled: z.boolean(), named: namedSchema.optional() }).strict()
const pythonFields = fields.extend({ siteId: z.string().regex(/^python-[a-f0-9]{32}$/) })
const pythonSchema = z.object({ publication: pythonFields.refine(validUrlState), enabled: z.boolean(), named: namedSchema.optional() }).strict()
const pythonOverviewSchema = z.object({ publications: z.array(pythonFields.refine(validUrlState)).max(HOSTING_INSTALLED_LIMIT),
  limit: z.literal(HOSTING_INSTALLED_LIMIT), enabled: z.boolean(), named: namedSchema.optional(),
}).strict().refine(value => new Set(value.publications.map(item => item.siteId)).size === value.publications.length)
const nodeOverviewSchema = z.object({ publications: z.array(nodeFields.refine(validUrlState)).max(HOSTING_INSTALLED_LIMIT),
  limit: z.literal(HOSTING_INSTALLED_LIMIT), enabled: z.boolean(), named: namedSchema.optional(),
}).strict().refine(value => new Set(value.publications.map(item => item.siteId)).size === value.publications.length)
const overviewSchema = z.object({
  publications: z.array(fields.extend({ siteName: z.string().max(60).nullable() }).refine(validUrlState)).max(HOSTING_INSTALLED_LIMIT),
  limit: z.literal(HOSTING_INSTALLED_LIMIT), named: namedSchema.optional(),
}).strict().refine(value =>
  new Set(value.publications.map(item => item.siteId)).size === value.publications.length,
)

export type StaticPublication = PublicationFields & { siteName?: string | null; named?: z.infer<typeof namedFields> }
type Snapshot = { publications: StaticPublication[]; limit: number; enabled?: boolean; named?: NamedSnapshot }
type Selection = { zoneId: string; subdomain: string }
export type NodePublicationRead = (url: string, method?: "POST", body?: unknown) => Promise<Record<string, unknown>>
type Action = "publish-public" | "unpublish-public"
const intervalMs = 1000
const deadlineMs = 75000

export const isActivePublication = (item: StaticPublication) =>
  item.state !== "stopped" && item.state !== "failed"
const isTransition = (item: StaticPublication) =>
  item.state === "starting" || item.state === "stopping" ||
  (item.state === "url-assigned" && item.reason === "public-https-checking")

/** Catalog shortcuts expose only addresses confirmed by the existing publication inventory. */
export async function readVerifiedCatalogPublicLinks(kind: PublicationKind, token: string, signal: AbortSignal) {
  const path = kind === "site" ? "/api/v1/sites/publications"
    : kind === "node" ? api + "/publication" : "/api/v1/python-projects/publication"
  const response = await fetch(path, {
    credentials: "same-origin", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    headers: kind !== "site" && token ? { "X-PocketHost-Node-Owner": token } : {},
  })
  if (!response.ok) return new Map<string, string>()
  const snapshot = (kind === "site" ? overviewSchema : kind === "node" ? nodeOverviewSchema : pythonOverviewSchema).parse(await response.json())
  const links = new Map<string, string>()
  for (const publication of snapshot.publications) {
    if (publication.state === "url-assigned" && publication.reason === "public-https-verified" && publication.url)
      links.set(publication.siteId, publication.url)
  }
  for (const publication of snapshot.named?.publications ?? []) {
    if (publication.kind !== kind) continue
    links.delete(publication.siteId)
    if (publication.phase === "published" && publication.desired === "published" && publication.https === "reachable" &&
        publication.application === "ready" && publication.connector === "running")
      links.set(publication.siteId, publication.url)
  }
  return links
}

export async function readStaticPublicationZones() {
  const response = await fetch("/api/v1/sites/named-zones", {
    method: "GET", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error("Named publication unavailable")
  return zonesSchema.parse(await response.json()).zones
}

export function useStaticPublications(siteId: string | undefined, refreshToken: number, visible: boolean,
  kind: PublicationKind = "site", nodeRead: NodePublicationRead = requestJson, pythonToken = "") {
  const [snapshot, setSnapshot] = React.useState<Snapshot | null>(null)
  const [named, setNamed] = React.useState<NamedSnapshot | null>(null)
  const [zones, setZones] = React.useState<Zone[] | null>(null)
  const [zonesPending, setZonesPending] = React.useState(false)
  const [zonesError, setZonesError] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [foregroundPending, setForegroundPending] = React.useState(false)
  const [action, setAction] = React.useState<Action | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const inFlight = React.useRef<{ controller: AbortController; polling: boolean; writing: boolean } | null>(null)
  const deadline = React.useRef<number | null>(null)

  const namedRequest = React.useCallback(async (route: string, body?: unknown) => {
    if (kind === "node") return nodeRead(api + route, body ? "POST" : undefined, body)
    if (kind === "python") return pythonRequest(route, pythonToken, body)
    const response = await fetch("/api/v1/sites" + route, {
      method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      ...(body ? { headers: { "X-PocketHost-Intent": "public-static", "Content-Type": "application/json" }, body: JSON.stringify(body) } : { signal: AbortSignal.timeout(30000) }),
    })
    if (!response.ok) {
      if (body && route === "/named-publications") throw await namedPublicationRefusal(response)
      throw Error("Named publication unavailable")
    }
    return response.json() as Promise<unknown>
  }, [kind, nodeRead, pythonToken])

  const readZones = React.useCallback(async () => {
    setZonesPending(true)
    setZonesError(false)
    try { setZones(kind === "site" ? await readStaticPublicationZones() : zonesSchema.parse(await namedRequest("/named-zones")).zones) }
    catch { setZones(null); setZonesError(true) }
    finally { setZonesPending(false) }
  }, [kind, namedRequest])

  const read = React.useCallback(async (nextAction?: Action, polling = false, selection?: Selection | "named") => {
    if (nextAction && !siteId) return
    if (inFlight.current) {
      // A foreground request may supersede a silent GET, never another write.
      if (polling || !inFlight.current.polling) return
      inFlight.current.controller.abort()
    }
    const controller = new AbortController()
    inFlight.current = { controller, polling, writing: nextAction !== undefined }
    const current = () => inFlight.current?.controller === controller
    setBusy(true)
    setForegroundPending(!polling && !nextAction)
    setAction(nextAction ?? null)
    if (!polling) { setError(null); setNotice(null) }
    try {
      if (nextAction && selection && siteId) {
        const body = nextAction === "publish-public" && selection !== "named"
          ? { action: "publish", approved: true, siteId, ...selection }
          : { action: "unpublish", approved: true, siteId }
        const parsed = namedSchema.parse(await namedRequest("/named-publications", body))
        if (current()) setNamed(parsed)
        return
      }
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
          setSnapshot({ publications: [parsed.publication], limit: HOSTING_INSTALLED_LIMIT, enabled: parsed.enabled })
          if (parsed.named) setNamed(parsed.named)
        } else {
          const parsed = (kind === "node" ? nodeOverviewSchema : pythonOverviewSchema).parse(data)
          setSnapshot(parsed)
          if (parsed.named) setNamed(parsed.named)
        }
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
        const parsed = siteSchema.parse(data)
        const item = parsed.publication
        if (parsed.named) setNamed(parsed.named)
        if (item.siteId !== siteId) throw new Error("mismatched publication")
        setSnapshot({ publications: [item], limit: HOSTING_INSTALLED_LIMIT })
      } else {
        const parsed = overviewSchema.parse(data)
        setSnapshot(parsed)
        if (parsed.named) setNamed(parsed.named)
      }
    } catch (failure) {
      // A refused hostname is not an unknown transport outcome. Re-read the
      // authoritative Named state once; never replay a POST.
      if (current() && nextAction === "publish-public" && selection && selection !== "named" &&
          failure instanceof NamedPublicationRefusal && failure.isConflict) {
        try {
          const observed = namedSchema.parse(await namedRequest("/named-publications"))
          if (current()) {
            setNamed(observed)
            setNotice(failure.message)
          }
          return
        } catch { /* Unknown readback remains blocked. */ }
      }
      if (current() && failure instanceof NamedPublicationRefusal) {
        setError(failure.message + (failure.message.includes("Refresh") ? "" : " Refresh before another action."))
      } else if (current()) setError(kind !== "site" && !siteId ?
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
  }, [siteId, kind, nodeRead, pythonToken, namedRequest])

  React.useEffect(() => {
    let current = true
    if (visible) void Promise.resolve().then(() => {
      if (current) void read()
    })
    return () => {
      current = false
      // Returning to the tab or refreshing needs a new observation, not the previous GET.
      // An admitted publication mutation keeps its own lifecycle and is never replayed.
      const previous = inFlight.current
      if (previous && !previous.writing) {
        inFlight.current = null
        previous.controller.abort()
      }
    }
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

  const merged = React.useMemo(() => {
    if (!snapshot || !named) return snapshot
    const namedRows: StaticPublication[] = named.publications.filter(item => item.kind === kind && (!siteId || item.siteId === siteId)).map(item => ({
      siteId: item.siteId, state: item.phase === "published" ? "url-assigned" : "unknown",
      url: item.phase === "published" ? item.url : null, reason: null, named: item,
    }))
    return { ...snapshot, named, publications: [...snapshot.publications.filter(item => !namedRows.some(row => row.siteId === item.siteId)), ...namedRows] }
  }, [snapshot, named, kind, siteId])
  return { snapshot: merged, foregroundPending, action, error, notice, read, zones, zonesPending, zonesError, readZones }
}
