import * as React from "react"
import { readNodeRuntimeCatalog, type NodeRuntimeEntry } from "@/lib/node-hosting-client"
import { parseFleetSites, type FleetSite } from "@/lib/site-fleet-schema"

type InventoryStatus = "loading" | "enabled" | "disabled" | "unavailable"
export type Inventory<T> = { status: InventoryStatus; items: T[]; previousStatus?: Exclude<InventoryStatus, "loading">; error?: string }

export function displayStatus<T>(inventory: Inventory<T>): InventoryStatus {
  return inventory.status === "loading" ? inventory.previousStatus ?? "loading" : inventory.status
}

const loadingSites: Inventory<FleetSite> = { status: "loading", items: [] }
const loadingNodes: Inventory<NodeRuntimeEntry> = { status: "loading", items: [] }

async function readStaticHosting(signal: AbortSignal): Promise<Inventory<FleetSite>> {
  const response = await fetch("/api/v1/sites", {
    credentials: "same-origin", cache: "no-store", signal,
  })
  if (response.status === 404) return { status: "disabled", items: [] }
  if (response.status === 403) throw new Error("Static hosting access denied.")
  if (!response.ok) throw new Error("Could not load static deployments.")
  try { return { status: "enabled", items: parseFleetSites(await response.json()) } }
  catch { throw new Error("Invalid static site inventory.") }
}

async function readNodeHosting(signal: AbortSignal): Promise<Inventory<NodeRuntimeEntry>> {
  // Shared read-only contract also used by Deployments; runtime is needed for real state.
  const catalog = await readNodeRuntimeCatalog(signal)
  return { status: catalog.enabled ? "enabled" : "disabled", items: catalog.projects }
}

export function useHostingInventory() {
  const [staticInventory, setStaticInventory] = React.useState<Inventory<FleetSite>>(loadingSites)
  const [nodeInventory, setNodeInventory] = React.useState<Inventory<NodeRuntimeEntry>>(loadingNodes)
  const [generation, setGeneration] = React.useState(0)
  React.useEffect(() => {
    const controller = new AbortController()
    const requestSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])
    // Invalidate prior inventory when Refresh starts, without an effect-time sync setState.
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return
      setStaticInventory(previous => ({ status: "loading", items: previous.items,
        previousStatus: previous.status === "loading" ? previous.previousStatus : previous.status }))
      setNodeInventory(previous => ({ status: "loading", items: previous.items,
        previousStatus: previous.status === "loading" ? previous.previousStatus : previous.status }))
    })
    void readStaticHosting(requestSignal)
      .then(value => { if (!controller.signal.aborted) setStaticInventory(value) })
      .catch(cause => {
        if (!controller.signal.aborted) setStaticInventory({ status: "unavailable", items: [],
          error: cause instanceof Error ? cause.message : "Could not load static deployments." })
      })
    void readNodeHosting(requestSignal)
      .then(value => { if (!controller.signal.aborted) setNodeInventory(value) })
      .catch(() => {
        if (!controller.signal.aborted) setNodeInventory({ status: "unavailable", items: [], error: "Could not load verified Node deployments." })
      })
    return () => controller.abort()
  }, [generation])

  return {
    staticInventory, nodeInventory,
    refresh: () => setGeneration(value => value + 1),
    loading: staticInventory.status === "loading" || nodeInventory.status === "loading",
  }
}
