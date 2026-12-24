import * as React from "react"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { parseH3Files, type H3Files } from "@/lib/termux-center-schema"
import { endpoint, readSignal } from "./site-client"

// An immutable active release with identical verified totals is the same read-only asset scope.
function sameAssetScope(a: FleetSite, b: FleetSite) {
  return a.id === b.id && a.activeRelease !== null &&
    a.activeRelease === b.activeRelease && a.fileCount === b.fileCount &&
    a.bytes === b.bytes && a.state !== "unknown" && b.state !== "unknown"
}

/** Read-only active-release assets with cancel/reopen and revision scoping. */
export function useSiteAssets(
  site: FleetSite,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
  busy: boolean,
) {
  const [assets, setAssets] = React.useState<H3Files | null>(null)
  const [assetsLoading, setAssetsLoading] = React.useState(false)
  // A changed release or unverified scope invalidates the list in the same render.
  // A completed immutable release list survives equivalent inventory refreshes.
  const [assetRevision, setAssetRevision] = React.useState(site)
  const opened = React.useRef(false)
  const sequence = React.useRef(0)
  const verified = React.useRef<FleetSite | null>(null)

  const resetAssets = () => {
    sequence.current += 1
    opened.current = false
    verified.current = null
    setAssets(null)
    setAssetsLoading(false)
  }

  React.useEffect(() => {
    sequence.current += 1
    const revision = sequence.current
    if (opened.current && verified.current && sameAssetScope(verified.current, site)) {
      return () => { sequence.current += 1 }
    }
    opened.current = false
    verified.current = null
    void Promise.resolve().then(() => {
      if (revision !== sequence.current) return
      setAssets(null)
      setAssetsLoading(false)
    })
    return () => { sequence.current += 1 }
  }, [site])

  const toggleAssets = () => {
    if (opened.current) {
      // Hiding while a GET is pending does not wait for a possibly stalled host.
      resetAssets()
      return
    }
    if (busy || site.state === "unknown" || !site.activeRelease) return
    opened.current = true
    setAssetRevision(site)
    sequence.current += 1
    const request = sequence.current
    const current = () => request === sequence.current && opened.current
    setAssets(null)
    setAssetsLoading(true)
    setError(null)
    void fetch(endpoint + "/" + site.id + "/files", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal: readSignal(),
    }).then(async response => {
      if (!response.ok) throw new Error("Active site files are unavailable.")
      const files = parseH3Files(await response.json())
      // The asset list and summary are separate reads. Reject a stale or
      // incomplete list instead of presenting it as the current release.
      if (files.length !== site.fileCount ||
          files.reduce((total, file) => total + file.bytes, 0) !== site.bytes)
        throw new Error("Asset inventory does not match the current site. Refresh and retry.")
      return files
    }).then(parsed => {
      if (current()) {
        verified.current = site
        setAssets(parsed)
      }
    }).catch(cause => {
      if (!current()) return
      // A failed read closes the inventory; the next Inspect click must retry.
      opened.current = false
      verified.current = null
      setAssets(null)
      setError(cause instanceof Error ? cause.message : "Asset inventory unavailable.")
    }).finally(() => {
      if (request === sequence.current) setAssetsLoading(false)
    })
  }

  return {
    assets: assetRevision === site || sameAssetScope(assetRevision, site) ? assets : null,
    assetsLoading: assetRevision === site ? assetsLoading : false,
    toggleAssets, resetAssets,
  }
}
