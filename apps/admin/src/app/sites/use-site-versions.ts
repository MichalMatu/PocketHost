import * as React from "react"
import { parseFleetReleases, type FleetRelease, type FleetSite } from "@/lib/site-fleet-schema"
import { endpoint, readSignal } from "./site-client"

// A matching release summary permits displaying the last verified list, never
// authorizing a mutation until the current inventory revision has been read.
function sameVersionScope(a: FleetSite, b: FleetSite) {
  return a.id === b.id && a.activeRelease === b.activeRelease &&
    a.previousRelease === b.previousRelease && a.releases === b.releases &&
    a.fileCount === b.fileCount && a.bytes === b.bytes &&
    a.state !== "unknown" && b.state !== "unknown"
}

export function useSiteVersions(
  site: FleetSite, epoch: React.RefObject<number>,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
  busy: boolean,
) {
  const [snapshot, setSnapshot] = React.useState<{ site: FleetSite; versions: FleetRelease[] } | null>(null)
  const [loading, setVersionsLoading] = React.useState(false)
  const versions = snapshot && (snapshot.site === site || sameVersionScope(snapshot.site, site)) ? snapshot.versions : null
  const versionsLoading = loading || Boolean(snapshot && snapshot.site !== site)
  const opened = React.useRef(false)
  const requestSequence = React.useRef(0)
  // Keep the fetch callback stable across hook renders where callers provide
  // fresh epoch/error callback wrappers but the verified site is unchanged.
  const currentScope = React.useRef({ epoch, setError })
  React.useEffect(() => { currentScope.current = { epoch, setError } }, [epoch, setError])

  const load = React.useCallback(() => {
    const revision = currentScope.current.epoch.current
    const request = ++requestSequence.current
    const current = () =>
      revision === currentScope.current.epoch.current && request === requestSequence.current
    setVersionsLoading(true)
    void fetch(endpoint + "/" + site.id + "/releases", {
      credentials: "same-origin", cache: "no-store", signal: readSignal(),
    }).then(async response => {
      if (!response.ok) throw new Error("Version history is unavailable.")
      const releases = parseFleetReleases(await response.json())
      // The history response may be older than the verified site inventory.
      // Never offer restore/prune controls for a mismatched active/rollback release.
      const active = releases.find(release => release.active)
      if (releases.length !== site.releases ||
          (active?.id ?? null) !== (site.activeRelease ?? null) ||
          (releases.find(release => release.rollbackTarget)?.id ?? null) !== (site.previousRelease ?? null) ||
          (active && (active.fileCount !== site.fileCount || active.bytes !== site.bytes)))
        throw new Error("Version history does not match the current site. Refresh and retry.")
      return releases
    }).then(parsed => {
      if (current() && opened.current) setSnapshot({ site, versions: parsed })
    }).catch(cause => {
      if (current() && opened.current) {
        opened.current = false
        setSnapshot(null)
        currentScope.current.setError(cause instanceof Error ? cause.message : "Version inventory unavailable.")
      }
    }).finally(() => {
      if (current()) setVersionsLoading(false)
    })
  }, [site])

  React.useEffect(() => {
    // A new verified inventory revision supersedes all prior version GETs.
    const revision = ++requestSequence.current
    void Promise.resolve().then(() => {
      if (revision !== requestSequence.current) return
      setSnapshot(previous => previous && sameVersionScope(previous.site, site) ? previous : null)
      setVersionsLoading(false)
      if (opened.current) load()
    })
  }, [load, site])

  React.useEffect(() => () => { requestSequence.current += 1 }, [])

  const toggleVersions = () => {
    if (opened.current) {
      // Closing must release the loading state without waiting for a hung GET.
      // A later reopen must not accept the previously opened request's reply.
      opened.current = false
      requestSequence.current += 1
      setSnapshot(null)
      setVersionsLoading(false)
      return
    }
    if (versionsLoading || busy) return
    opened.current = true
    setError(null)
    load()
  }

  return { versions, versionsLoading, toggleVersions }
}
