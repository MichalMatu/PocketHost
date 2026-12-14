import * as React from "react"
import { RefreshStatus } from "@/components/refresh-status"
import { ContentLoading, inventoryViewportClass } from "@/components/content-loading"
import { InventorySortButton, inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Input } from "@/components/ui/input"
import { endpoint, inspect } from "./admin-actions-api"

type CommandResponse = { operation: string; result: { exit: number; output: string } }

type PackageEcosystem = "termux" | "node" | "python"
type InstalledPackage = { name: string; version: string }
type AvailablePackage = { name: string; description: string }
type PackageSummary = {
  installed: Array<InstalledPackage & { ecosystem: PackageEcosystem }>
  state: string
  truncated: boolean
  observedAt: string
  updates: { state: string; candidates: string[] }
}
type PackageKind = "install" | "remove" | "upgrade" | "upgrade-all"
type StandardPlan = { missingStandard: string[]; selectedVersions: Record<string, string>; state: string }
type HostingPlan = { missingPython: string[]; selectedVersions: Record<string, string>; state: string; missingBase: string[]; versionConflicts: string[]; standard: StandardPlan }
type SelectedPackage = { name: string; ecosystem: PackageEcosystem; version?: string; description?: string }
type PackagePlan = { kind: PackageKind; name?: string; output: string }
type PackageInventory = { packages: InstalledPackage[]; truncated: boolean }

const validPackageName = (value: string) => /^[a-z0-9][a-z0-9+.-]{0,39}$/.test(value)

export function PackageManager({
  summary, summaryError = false, summaryLoading = false, refreshToken = 0, onChanged, initialPackage,
}: {
  summary?: PackageSummary | null
  summaryError?: boolean
  summaryLoading?: boolean
  refreshToken?: number
  onChanged?: () => void
  initialPackage?: "ttyd"
}) {
  const [ecosystem, setEcosystem] = React.useState<PackageEcosystem>("termux")
  const [view, setView] = React.useState<"installed" | "available">(initialPackage ? "available" : "installed")
  const [installed, setInstalled] = React.useState<PackageInventory | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [reload, setReload] = React.useState(0)
  const [query, setQuery] = React.useState(initialPackage ?? "")
  const [sort, setSort] = React.useState<"name" | "version">("name")
  const [descending, setDescending] = React.useState(false)
  const [selected, setSelected] = React.useState<SelectedPackage | null>(null)
  const [found, setFound] = React.useState<{ packages: AvailablePackage[]; truncated: boolean } | null>(null)
  const [catalogBusy, setCatalogBusy] = React.useState(Boolean(initialPackage))
  const [operationBusy, setOperationBusy] = React.useState(false)
  const [plan, setPlan] = React.useState<PackagePlan | null>(null)
  const [hostingPlan, setHostingPlan] = React.useState<HostingPlan | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [inventoryError, setInventoryError] = React.useState(false)
  const [message, setMessage] = React.useState<string | null>(null)
  const [output, setOutput] = React.useState("")

  React.useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      setLoading(true)
      const result = await inspect<PackageInventory>("packages")
      if (!Array.isArray(result.packages) || result.packages.length > 700 ||
        result.packages.some(item => !item || typeof item.name !== "string" || typeof item.version !== "string"))
        throw new Error("Invalid package inventory")
      if (active) { setInstalled(result); setInventoryError(false) }
    }).catch(() => { if (active) setInventoryError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refreshToken, reload])

  React.useEffect(() => {
    if (!initialPackage) return
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      const result = await inspect<{ packages: AvailablePackage[]; truncated: boolean }>("search-packages", initialPackage)
      if (!Array.isArray(result.packages) || result.packages.length > 60) throw new Error("Invalid catalog")
      if (!active) return
      setFound(result)
      const exact = result.packages.find(item => item.name === initialPackage)
      if (exact) setSelected({ ...exact, ecosystem: "termux" })
    }).catch(() => { if (active) setError("Termux catalog search failed.") })
      .finally(() => { if (active) setCatalogBusy(false) })
    return () => { active = false }
  }, [initialPackage])

  // Installed inventory and catalog search share an input, but switching back
  // to installed must not retain a catalog-only filter or package selection.
  const changeView = (next: "installed" | "available") => {
    setHostingPlan(null); setView(next)
    if (next === "installed") setQuery("")
    setSelected(null); setPlan(null); setError(null); setMessage(null); setOutput("")
  }
  const changeEcosystem = (next: PackageEcosystem) => {
    setHostingPlan(null); setEcosystem(next); setView("installed"); setQuery(""); setSelected(null); setPlan(null); setFound(null)
    setError(null); setMessage(null); setOutput("")
  }
  const choose = (item: SelectedPackage) => {
    setHostingPlan(null); setSelected(item); setPlan(null); setError(null); setMessage(null); setOutput("")
  }
  const changeQuery = (value: string) => {
    setHostingPlan(null); setQuery(value); setPlan(null); setFound(null); setSelected(null); setError(null)
  }
  const visible = (ecosystem === "termux"
    ? (installed?.packages ?? []).map(item => ({ ...item, ecosystem: "termux" as const }))
    : (summary?.installed ?? []).filter(item => item.ecosystem === ecosystem))
    .filter(item => (item.name + " " + item.version).toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => {
      const comparison = a[sort].localeCompare(b[sort], undefined, { numeric: true }) || a.name.localeCompare(b.name)
      return descending ? -comparison : comparison
    })
  const chooseSort = (column: "name" | "version") => {
    if (sort === column) setDescending(previous => !previous)
    else { setSort(column); setDescending(false) }
  }
  const searchCatalog = async () => {
    const term = query.trim().toLowerCase()
    if (catalogBusy || operationBusy || ecosystem !== "termux" || !validPackageName(term)) return
    setView("available"); setCatalogBusy(true); setError(null); setFound(null)
    setSelected(null); setPlan(null); setHostingPlan(null); setMessage(null); setOutput("")
    try {
      const result = await inspect<{ packages: AvailablePackage[]; truncated: boolean }>("search-packages", term)
      if (!Array.isArray(result.packages) || result.packages.length > 60) throw new Error("Invalid catalog")
      setFound(result)
    } catch { setError("Termux catalog search failed.") }
    finally { setCatalogBusy(false) }
  }
  const request = async (kind: PackageKind | "refresh", preview: boolean, name?: string): Promise<CommandResponse> => {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: preview ? "package-preview" : "package",
        name: kind,
        path: kind === "install" || kind === "remove" || kind === "upgrade" ? name : undefined,
      }),
    })
    if (!response.ok) {
      if (response.status === 409) {
        const detail = await response.json().catch(() => null) as { reason?: string } | null
        if (detail?.reason === "apt-download-not-found") throw new Error("Package download returned 404. Use Check updates, then preview again")
      }
      throw new Error("HTTP " + response.status)
    }
    const data = await response.json() as CommandResponse
    if (!data?.result || typeof data.result.exit !== "number" || typeof data.result.output !== "string")
      throw new Error("Invalid apt response")
    if (data.result.exit !== 0) throw new Error("apt exit " + data.result.exit)
    return data
  }
  const preview = async (kind: PackageKind) => {
    const name = kind === "upgrade-all" ? undefined : selected?.ecosystem === "termux" ? selected.name : undefined
    if (operationBusy || catalogBusy || (kind !== "upgrade-all" && (!name || !validPackageName(name)))) return
    setOperationBusy(true); setHostingPlan(null); setPlan(null); setError(null); setMessage(null); setOutput("")
    try {
      const data = await request(kind, true, name)
      setPlan({ kind, name, output: data.result.output })
      setOutput(data.result.output)
      setMessage("Preview ready · no changes made")
    } catch (cause) {
      setError("Preview failed (" + (cause instanceof Error ? cause.message : "unknown") + "). No changes made.")
    } finally { setOperationBusy(false) }
  }
  const reconcile = () => {
    setHostingPlan(null); setReload(current => current + 1)
    onChanged?.()
  }
  const confirmation = useActionConfirmation(
    JSON.stringify([refreshToken, reload, ecosystem, view, selected, plan, hostingPlan, installed]),
    !operationBusy && !catalogBusy && ecosystem === "termux",
  )
  const requestHosting = async (action: "hosting-preview" | "hosting-prepare", reviewed?: HostingPlan) => {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
      credentials: "same-origin",
      body: JSON.stringify({ action, ...(reviewed ? { content: JSON.stringify({
        missingPython: reviewed.missingPython, selectedVersions: reviewed.selectedVersions,
        standard: { missingStandard: reviewed.standard.missingStandard, selectedVersions: reviewed.standard.selectedVersions },
      }) } : {}) }),
    })
    if (!response.ok) throw new Error("Hosting preparation requires review")
    return response.json()
  }
  const previewHosting = async () => {
    if (operationBusy || catalogBusy) return
    setOperationBusy(true); setHostingPlan(null); setPlan(null); setError(null); setMessage(null); setOutput("")
    try {
      const data = await requestHosting("hosting-preview")
      const next = data?.plan as HostingPlan | undefined
      if (!next || !Array.isArray(next.missingPython) || !Array.isArray(next.missingBase) ||
          !Array.isArray(next.versionConflicts) || !next.selectedVersions ||
          !next.standard || !Array.isArray(next.standard.missingStandard) || !next.standard.selectedVersions)
        throw new Error("Invalid hosting plan")
      if (!["preview-ready", "packages-present"].includes(next.state)) {
        const items = [...next.missingBase, ...next.versionConflicts, ...next.missingPython]
        throw new Error("Hosting packages require review" + (items.length ? ": " + items.join(", ") : ""))
      }
      if (!["preview-ready", "packages-present"].includes(next.standard.state))
        throw new Error("Standard packages require review" + (next.standard.missingStandard.length ? ": " + next.standard.missingStandard.join(", ") : ""))
      setHostingPlan(next)
      setMessage(next.missingPython.length || next.standard.missingStandard.length ? "Hosting package preview ready" : "Host packages present · verify Python profile")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Hosting preview unavailable")
    } finally { setOperationBusy(false) }
  }
  const applyHosting = async () => {
    const approved = hostingPlan
    if (!approved || operationBusy || catalogBusy) return
    if (!await confirmation.confirm({
      title: "Prepare hosting",
      description: "Prepare the reviewed standard tools and dedicated Debian Python profile. No service activation is requested.",
      confirmLabel: "Prepare hosting",
      destructive: false,
    })) return
    setOperationBusy(true); setHostingPlan(null); setPlan(null); setError(null); setMessage(null); setOutput("")
    try {
      const result = await requestHosting("hosting-prepare", approved)
      if (result?.state !== "runtime-qualified") throw new Error("Hosting result unconfirmed")
      setMessage(result.restartRequired ? "Python runtime ready · panel restart required to activate" : "Hosting runtime ready")
    } catch {
      setError("Hosting preparation unconfirmed. Inspect the result before retrying; no automatic retry.")
    } finally { setOperationBusy(false); reconcile() }
  }
  const apply = async () => {
    const approved = plan
    if (!approved || operationBusy ||
      (approved.kind !== "upgrade-all" && (selected?.ecosystem !== "termux" || selected.name !== approved.name))) return
    if (!await confirmation.confirm({
      title: "Apply package changes",
      description: "Apply Termux " + approved.kind +
        (approved.name ? " " + approved.name : "") + " after preview? This changes installed packages.",
      confirmLabel: "Apply changes",
      destructive: approved.kind === "remove",
    })) return
    setOperationBusy(true); setPlan(null); setError(null); setMessage(null); setOutput("")
    try {
      const data = await request(approved.kind, false, approved.name)
      setOutput(data.result.output)
      setMessage("Operation completed · inventory refresh requested")
    } catch (cause) {
      setError("Result unconfirmed (" + (cause instanceof Error ? cause.message : "connection lost") +
        "). Inspect installed packages before retrying. No automatic retry.")
    } finally {
      setOperationBusy(false); setFound(null); reconcile()
    }
  }
  const refreshIndexes = async () => {
    if (operationBusy || !await confirmation.confirm({
      title: "Refresh package indexes",
      description: "Refresh Termux apt indexes? This changes local package metadata.",
      confirmLabel: "Refresh indexes",
    })) return
    setOperationBusy(true); setHostingPlan(null); setPlan(null); setMessage(null); setError(null); setOutput("")
    try {
      const data = await request("refresh", false)
      setOutput(data.result.output)
      setMessage("Package indexes refreshed")
    } catch (cause) {
      setError("Index refresh result unconfirmed (" + (cause instanceof Error ? cause.message : "connection lost") + ").")
    } finally {
      setOperationBusy(false); setFound(null); reconcile()
    }
  }
  const selectedInstalled = selected?.ecosystem === "termux" &&
    installed?.packages.some(item => item.name === selected.name)
  const canManage = selected?.ecosystem === "termux" && validPackageName(selected.name)
  const isBusy = operationBusy || catalogBusy
  const cachedUpdateHints = new Set(summary?.updates.state === "cached-unverified"
    ? summary.updates.candidates : [])
  const counts = {
    termux: installed?.packages.length ?? null,
    node: summary?.installed.filter(item => item.ecosystem === "node").length ?? null,
    python: summary?.installed.filter(item => item.ecosystem === "python").length ?? null,
  }

  const installedView = ecosystem !== "termux" || view === "installed"
  const inventoryPending = ecosystem === "termux" ? loading : summaryLoading || (!summary && !summaryError)
  const inventoryFailed = ecosystem === "termux" ? inventoryError : summaryError
  const hasInventory = ecosystem === "termux" ? installed !== null : summary != null
  const feedback = installedView && (inventoryPending || inventoryFailed)
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2" data-package-view-toolbar="">
    <div className="flex flex-wrap items-center gap-2" aria-label="Package ecosystems">
      {(["termux", "node", "python"] as const).map(item =>
        <Button key={item} variant={ecosystem === item ? "secondary" : "outline"}
          onClick={() => changeEcosystem(item)} disabled={isBusy}>
          {item === "termux" ? "Termux" : item === "node" ? "Node" : "Python"} · <span className="min-w-[3ch] text-right tabular-nums">{counts[item] ?? "—"}</span>
        </Button>)}
    </div>

    {ecosystem === "termux" && <div role="tablist" aria-label="Package views" className="flex flex-wrap gap-2">
      <Button role="tab" aria-selected={view === "installed"}
        variant={view === "installed" ? "secondary" : "outline"} disabled={isBusy}
        onClick={() => changeView("installed")}>Installed</Button>
      <Button role="tab" aria-selected={view === "available"}
        variant={view === "available" ? "secondary" : "outline"} disabled={isBusy}
        onClick={() => changeView("available")}>Available</Button>
    </div>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-44 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Search packages" className="pl-9" placeholder={view === "available" ? "Search catalog…" : "Search packages…"}
          value={query} disabled={isBusy} onChange={event => changeQuery(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && ecosystem === "termux") void searchCatalog() }} />
      </div>
      {ecosystem === "termux" && <>
        <Button variant="outline" disabled={isBusy || !validPackageName(query.trim().toLowerCase())}
          onClick={() => void searchCatalog()}>Search catalog</Button>
        <Button variant="outline" disabled={isBusy}
          title="Refreshes local apt metadata only; it does not install updates"
          onClick={() => void refreshIndexes()}>Check updates</Button>
        <Button variant="outline" disabled={isBusy}
          onClick={() => void preview("upgrade-all")}>Preview all upgrades</Button>
        <Button variant="outline" disabled={isBusy} onClick={() => void previewHosting()}>Prepare hosting</Button>
      </>}
    </div>

    {installedView && <div className={inventoryViewportClass} data-package-inventory="">
        <table className="w-full min-w-[22rem] table-fixed text-sm" aria-label="Installed packages">
          <colgroup><col className={ecosystem === "termux" ? "w-[44%]" : "w-3/5"} /><col className={ecosystem === "termux" ? "w-[32%]" : "w-2/5"} />{ecosystem === "termux" && <col className="w-[24%]" />}</colgroup>
          <thead className={inventoryTableHeadClass}>
            <tr className="border-b">
              <th scope="col" className={inventoryTableCellClass} aria-sort={sort === "name" ? (descending ? "descending" : "ascending") : "none"}>
                <InventorySortButton label="Package" active={sort === "name"} descending={descending} onClick={() => chooseSort("name")} />
              </th>
              <th scope="col" className={inventoryTableCellClass} aria-sort={sort === "version" ? (descending ? "descending" : "ascending") : "none"}>
                <InventorySortButton label="Version" active={sort === "version"} descending={descending} onClick={() => chooseSort("version")} />
              </th>
              {ecosystem === "termux" && <th scope="col" className={inventoryTableCellClass}>Updates</th>}
            </tr>
          </thead>
          <tbody>
            {inventoryPending && !hasInventory && <tr><td colSpan={ecosystem === "termux" ? 3 : 2} className="p-3"><ContentLoading label="Loading package inventory" rows={3} /></td></tr>}
            {visible.map(item => <tr key={item.ecosystem + ":" + item.name}
              className={selected?.ecosystem === item.ecosystem && selected.name === item.name ? "bg-muted/50" : "border-b"}>
              <td className="px-3 py-2"><Button type="button" variant="link" className="max-w-full min-w-8 justify-start truncate px-0"
                disabled={isBusy} onClick={() => choose(item)}>{item.name}</Button></td>
              <td className="break-all px-3 py-2 font-mono text-xs">{item.version}</td>
              {ecosystem === "termux" && <td className="px-3 py-2 text-xs">
                {cachedUpdateHints.has(item.name) ? <span className="text-muted-foreground">Cached hint</span> :
                  <span aria-label="No cached update hint" className="text-muted-foreground">—</span>}
              </td>}
            </tr>)}
          </tbody>
        </table>
        {hasInventory && visible.length === 0 && !inventoryFailed && <p className="p-3 text-sm text-muted-foreground">No matching installed packages.</p>}
      </div>}
    {installedView && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <RefreshStatus pageRead pending={inventoryPending} className="text-xs">
        {feedback ? inventoryPending ? <span className="sr-only">Reading package inventory…</span> : ecosystem === "termux" ? "Termux inventory unavailable. " + (installed ? "Showing last successful result." : "Try Refresh.") : "Ecosystem metadata may be outdated." : null}
      </RefreshStatus>
      {ecosystem === "termux" && <span className="tabular-nums">{installed?.truncated ? "Partial inventory · " : ""}{summary?.updates.state === "cached-unverified" ? summary.updates.candidates.length + " cached update hints · unverified" : ""}</span>}
      {ecosystem !== "termux" && <span>Read-only sample</span>}
    </div>}

    {ecosystem === "termux" && view === "available" && catalogBusy && <ContentLoading label="Searching package catalog" rows={2} />}
    {ecosystem === "termux" && view === "available" && !found && !catalogBusy &&
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        Search the Termux catalog above. Results are separate from installed packages and searching makes no changes.
      </p>}
    {found && ecosystem === "termux" && view === "available" && <div className="space-y-1">
      <p className="text-sm font-medium">Catalog results · {found.packages.length}{found.truncated ? "+" : ""}</p>
      <div className="max-h-56 overflow-auto rounded-md border">
        {found.packages.map(item => <button type="button" key={item.name}
          className="block w-full border-b p-2 text-left text-sm hover:bg-muted" disabled={isBusy}
          onClick={() => choose({ ecosystem: "termux", name: item.name, description: item.description,
            version: installed?.packages.find(entry => entry.name === item.name)?.version })}>
          <span className="font-medium">{item.name}</span>
          {item.description && selected?.name !== item.name && <span className="ml-2 text-muted-foreground">{item.description}</span>}
        </button>)}
        {found.packages.length === 0 && <p className="p-3 text-sm">No catalog matches.</p>}
      </div>
    </div>}

    {selected && <div className="space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{selected.name}</span>
        {selected.ecosystem === "termux" && <span className="text-xs text-muted-foreground">
          {selectedInstalled ? "Installed" : "Not installed"}
        </span>}
      </div>
      {selected.version && <p className="font-mono text-xs">{selected.version}</p>}
      {selected.ecosystem === "termux" && cachedUpdateHints.has(selected.name) &&
        <p className="text-muted-foreground text-xs">Cached update hint · verify with Check updates before applying.</p>}
      {selected.description && <p className="text-sm text-muted-foreground">{selected.description}</p>}
      {canManage && <div className="flex flex-wrap gap-2">
        <Button disabled={isBusy} onClick={() => void preview("install")}>Preview install</Button>
        <Button variant="outline" disabled={isBusy || !selectedInstalled}
          onClick={() => void preview("upgrade")}>Preview upgrade</Button>
        <Button variant="outline" disabled={isBusy || !selectedInstalled}
          onClick={() => void preview("remove")}>Preview removal</Button>
      </div>}
    </div>}

    {hostingPlan && ecosystem === "termux" && <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm font-medium">Hosting runtime</p>
      <p className="text-xs text-muted-foreground">{hostingPlan.missingPython.length
        ? hostingPlan.missingPython.map(name => name + " " + hostingPlan.selectedVersions[name]).join(" · ")
        : "Termux hosting packages present"} · Debian 12 ARM64 · Python 3.11</p>
      <p className="text-xs text-muted-foreground">{hostingPlan.standard.missingStandard.length
        ? Object.entries(hostingPlan.standard.selectedVersions).map(([name, version]) => name + " " + version).join(" · ")
        : "Standard tools verified"}</p>
      <Button disabled={isBusy} onClick={() => void applyHosting()}>Prepare reviewed runtime</Button>
    </div>}
    {plan && <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm font-medium">Preview: {plan.kind}{plan.name ? " · " + plan.name : ""}</p>
      <p className="text-xs text-muted-foreground">Apt simulation only. Confirm before applying.</p>
      <Button disabled={isBusy} onClick={() => void apply()}>Apply previewed changes</Button>
    </div>}
    {operationBusy && <p role="status">Termux operation in progress…</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    {output && <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-2 text-xs">{output}</pre>}
    {confirmation.dialog}
  </div>
}
