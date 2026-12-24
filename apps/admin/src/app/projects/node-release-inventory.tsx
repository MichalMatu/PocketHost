import { ReleaseHistoryRow } from "../hosting/release-history-row"
import { WorkspaceCard } from "@/components/project-workspace"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Candidate } from "./node-project-client"
import { releaseRole, shortRelease } from "./node-project-display"

type Props = {
  releases: Candidate[]
  loading: boolean
  error: boolean
  checked: boolean
  busy: boolean
  activeRelease: string | null | undefined
  running: boolean
  onRefresh: () => void
  onSelect?: (release: string) => void
  onPrune?: (release: string) => void
  protectedReleases?: readonly (string | null | undefined)[]
  standalone?: boolean
}

/** The parent owns fetches, revision checks and candidate selection. */
export function NodeReleaseInventory({
  releases, loading, error, checked, busy, activeRelease, running, onRefresh, onSelect, onPrune, protectedReleases = [], standalone = false,
}: Props) {
  const refresh = <Button variant="outline" disabled={busy || loading}
    onClick={() => onRefresh()}><RefreshCw aria-hidden="true" />Refresh releases</Button>
  const content = <section id="node-candidates" aria-label="Source candidates" className="space-y-2">
      {!standalone && <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Releases</h3>{refresh}
      </div>}
      {loading && <p role="status" className="text-xs text-muted-foreground">
        Reading releases for selected Node project…
      </p>}
      {error && <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-xs text-destructive">
          Could not read source releases for this project.
        </p>
        {!standalone && <Button variant="outline" disabled={busy}
          onClick={() => onRefresh()}>Retry releases</Button>}
      </div>}
      {!loading && !error && checked && releases.length === 0 &&
        <p role="status" className="text-xs text-muted-foreground">
          No source releases yet. Stage project source to prepare the first version.
        </p>}
      {!loading && !error && !checked &&
        <p className="text-xs text-muted-foreground">Releases not checked yet.</p>}
      {standalone ? <ul className="divide-y text-sm" aria-label="Source releases">
        {releases.map(release => <ReleaseHistoryRow key={release.id} actions={(onSelect || onPrune) && !release.candidate && release.sourceIntegrity === "verified" ? <>
          {onSelect && !release.candidate && release.sourceIntegrity === "verified" &&
            <Button size="sm" variant="outline" disabled={busy || loading || error || !checked}
              onClick={() => onSelect(release.id)}>Select candidate</Button>}
          {onPrune && !running && !release.candidate && !release.previousCandidate && release.id !== activeRelease &&
            !protectedReleases.includes(release.id) && release.sourceIntegrity === "verified" &&
            <Button size="sm" variant="outline" disabled={busy || loading || error || !checked}
              aria-label={"Delete release " + release.id} onClick={() => onPrune(release.id)}>Delete</Button>}
        </> : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{releaseRole(release, activeRelease, running)}</span>
              <span className="text-muted-foreground" title={release.id}>{shortRelease(release.id)}</span>
            </div>
            <span className="text-muted-foreground break-all">{release.dependencyPlan.packageName}@{release.dependencyPlan.packageVersion} · {release.dependencyPlan.dependencyCount} dependencies</span>
          </div>
          {release.sourceIntegrity === "legacy-needs-restaging" && <p className="text-destructive">Restaging required before use.</p>}
        </ReleaseHistoryRow>)}
      </ul> : <div className="space-y-2 text-sm">
        {releases.map(release => <div key={release.id} className="rounded-md border px-3 py-2">
          <details>
            <summary className="cursor-pointer">
              <span className="font-medium">{releaseRole(release, activeRelease, running)}</span>
              <span className="ml-2 text-xs text-muted-foreground" title={release.id}>{shortRelease(release.id)}</span>
            </summary>
            <p className="mt-2 text-xs text-muted-foreground">
              {release.dependencyPlan.packageName}@{release.dependencyPlan.packageVersion} · {release.dependencyPlan.dependencyCount} dependencies
            </p>
          </details>
          {release.sourceIntegrity === "legacy-needs-restaging" &&
            <p className="mt-1 text-xs text-destructive">Restaging required before use.</p>}
        </div>)}
      </div>}
    </section>
  return standalone ? <WorkspaceCard title="Releases">{content}</WorkspaceCard> : content
}
