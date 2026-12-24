import { useEffect, useState } from "react"
import { Link as RouterLink } from "react-router-dom"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"
import { api, parseNodeHealth, parseRuntimeState, requestJson, type Project } from "../projects/node-project-client"
import { readPythonHealth, type PythonProject } from "../projects/python/python-project-client"
import { parseFleetHealth, type FleetSite } from "@/lib/site-fleet-schema"
import { readVerifiedCatalogPublicLinks, type PublicationKind } from "../sites/use-static-publications"

type CatalogProject = FleetSite | (Pick<Project, "id"> & { kind?: "node" }) | PythonProject
type State = "running" | "stopped" | "unknown" | "not-provisioned"
type Access = { state?: State; local?: string; public?: string }
type Snapshot = { kind: PublicationKind; source: readonly CatalogProject[]; token: string; links: ReadonlyMap<string, Access> }
const noLinks: ReadonlyMap<string, Access> = new Map()
const privateIPv4 = /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/
const idPattern = /^(site|node|python)-[a-f0-9]{32}$/

async function readLanBind(signal: AbortSignal): Promise<string | null> {
  const response = await fetch("/api/v1/network-access", {
    credentials: "same-origin", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  })
  if (!response.ok) return null
  const report: { enabled?: unknown; bind?: unknown; siteUrl?: unknown; health?: { state?: unknown } } = await response.json()
  const bind = report?.bind
  if (report?.enabled !== true || report.health?.state !== "healthy" ||
      typeof bind !== "string" || !privateIPv4.test(bind) ||
      bind.split(".").some(part => String(Number(part)) !== part || Number(part) > 255) ||
      report.siteUrl !== "http://" + bind + ":18879/") return null
  return bind
}

async function observe(row: CatalogProject, kind: PublicationKind, token: string, bind: string | null, signal: AbortSignal): Promise<Access> {
  if (!idPattern.test(row.id) || !row.id.startsWith(kind + "-") || signal.aborted) return {}
  if (kind === "node") {
    const response = await requestJson(api + "/" + row.id + "/runtime", undefined, undefined, token, signal)
    const runtime = parseRuntimeState(response.runtime)
    if (!bind || signal.aborted || runtime.state !== "running" || !runtime.lanPort || !runtime.activeRelease)
      return { state: runtime.state }
    try {
      const observed = await requestJson(api + "/" + row.id + "/health", undefined, undefined, token, signal)
      const health = parseNodeHealth(observed.health)
      return { state: health.state, local: health.ready && health.release === runtime.activeRelease
        ? "http://" + bind + ":" + runtime.lanPort + "/" : undefined }
    } catch { return { state: runtime.state } }
  }
  if (!bind || !("state" in row) || row.state !== "running") return {}
  if (row.kind === "python") {
    const health = await readPythonHealth(row, token, signal)
    return health.ready && health.lanPort ? { local: "http://" + bind + ":" + health.lanPort + "/" } : {}
  }
  const response = await fetch("/api/v1/sites/" + row.id + "/health", {
    credentials: "same-origin", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
  })
  return response.ok && parseFleetHealth(await response.json())
    ? { local: "http://" + bind + ":18879/h2/" + row.id + "/" } : {}
}

/** Use existing owner reads once per catalog snapshot; no polling or publication actions. */
export function useHostingCatalogAccess(kind: PublicationKind, projects: readonly CatalogProject[], token: string, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  useEffect(() => {
    if (!enabled || projects.length === 0) return
    const controller = new AbortController()
    const { signal } = controller
    // Resolve shared reports once, with at most two per-project reads in flight.
    void Promise.resolve().then(async () => {
      if (signal.aborted) return
      const [bind, publicLinks] = await Promise.all([
        readLanBind(signal).catch(() => null),
        readVerifiedCatalogPublicLinks(kind, token, signal).catch(() => new Map<string, string>()),
      ])
      if (signal.aborted) return
      const links = new Map<string, Access>()
      let next = 0
      const worker = async () => {
        while (!signal.aborted && next < projects.length) {
          const project = projects[next++]
          const result = await observe(project, kind, token, bind, signal).catch(() => ({} as Access))
          if (signal.aborted) return
          // Do not turn a stopped or unverified runtime into a reachable public shortcut.
          const running = kind === "node" ? result.state === "running" : "state" in project && project.state === "running"
          links.set(project.id, { ...result, public: running ? publicLinks.get(project.id) : undefined })
        }
      }
      await Promise.all([worker(), worker()])
      if (!signal.aborted) setSnapshot({ kind, source: projects, token, links })
    })
    return () => controller.abort()
  }, [enabled, kind, projects, token])
  return enabled && snapshot?.kind === kind && snapshot.source === projects && snapshot.token === token
    ? snapshot.links : noLinks
}

/** Sibling of the project navigation control, so there are no links nested inside links. */
export function HostingCatalogLinks({ name, access, publishingPath }: { name: string; access?: Access; publishingPath?: string }) {
  // Leave one line at every width; publishing settings are navigation, not a publish action.
  const localAddress = access?.local ? new URL(access.local).host : null
  const settings = access && !access.public ? publishingPath : undefined
  return <div className="flex min-h-10 min-w-0 items-center gap-x-3 px-3 pb-2 pr-10 text-xs"
    aria-hidden={!localAddress && !access?.public && !settings ? true : undefined}>
    {localAddress && <a className={cn(buttonVariants({ variant: "link" }), "min-w-0 shrink justify-start px-0 text-xs font-normal underline tabular-nums")}
      aria-label={name + " on Wi-Fi: " + localAddress} title={access?.local}
      href={access?.local} target="_blank" rel="noopener noreferrer"><span className="truncate">{localAddress}</span></a>}
    {access?.public && <a className={cn(buttonVariants({ variant: "link" }), "shrink-0 px-0 text-xs font-normal underline")} aria-label={"Public: " + name}
      href={access.public} target="_blank" rel="noopener noreferrer">Public</a>}
    {settings && <RouterLink className={cn(buttonVariants({ variant: "link" }), "min-w-0 shrink-0 px-0 text-xs font-normal underline")}
      aria-label={"Public access settings: " + name} to={settings}>Public access</RouterLink>}
  </div>
}
