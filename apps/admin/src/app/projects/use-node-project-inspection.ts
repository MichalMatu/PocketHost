import * as React from "react"
import {
  api, parseCandidates, parseRuntimeState,
  type Candidate, type RuntimeState, type RuntimePlan,
} from "./node-project-client"

type ReadJson = (url: string) => Promise<Record<string, unknown>>

/** Read-only Node project inspection, scoped to the current selection generation. */
export function useNodeProjectInspection(getJson: ReadJson, resetRuntimeReviews: () => void) {
  const [releases, setReleases] = React.useState<Candidate[]>([])
  const [releasesLoading, setReleasesLoading] = React.useState(false)
  const [releasesChecked, setReleasesChecked] = React.useState(false)
  const [releasesError, setReleasesError] = React.useState(false)
  const [runtimeLoading, setRuntimeLoading] = React.useState(false)
  const [runtime, setRuntime] = React.useState<RuntimeState | null>(null)
  const [runtimePresentation, setRuntimePresentation] = React.useState<RuntimeState | null>(null)
  const [plan, setPlan] = React.useState<RuntimePlan | null>(null)
  const [executionEnabled, setExecutionEnabled] = React.useState(false)
  const generation = React.useRef(0)
  const releaseSequence = React.useRef(0)
  const runtimeSequence = React.useRef(0)

  const beginInspection = React.useCallback(() => {
    generation.current += 1
    releaseSequence.current += 1
    runtimeSequence.current += 1
    setRuntimeLoading(false)
    setReleases([])
    setReleasesLoading(false)
    setReleasesChecked(false)
    setReleasesError(false)
    setRuntime(null)
    setRuntimePresentation(null)
    setPlan(null)
    setExecutionEnabled(false)
    resetRuntimeReviews()
  }, [resetRuntimeReviews])

  React.useEffect(() => () => { generation.current += 1 }, [])

  const loadReleases = React.useCallback(async (id: string, expectedIds?: string[]): Promise<void> => {
    const selectedGeneration = generation.current
    const request = ++releaseSequence.current
    const current = () =>
      generation.current === selectedGeneration && releaseSequence.current === request
    setReleases([])
    setReleasesLoading(true)
    setReleasesChecked(false)
    setReleasesError(false)
    try {
      const data = await getJson(api + "/" + id + "/releases")
      if (!current()) {
        if (expectedIds) throw new Error("Release readback superseded.")
        return
      }
      const received = parseCandidates(data.releases)
      if (expectedIds && JSON.stringify(received.map(row => row.id).sort()) !== JSON.stringify([...expectedIds].sort()))
        throw new Error("Release inventory changed.")
      setReleases(received)
      setReleasesChecked(true)
    } catch (cause) {
      if (current()) setReleasesError(true)
      if (current() || expectedIds) throw cause
    } finally {
      if (current()) setReleasesLoading(false)
    }
  }, [getJson])

  const loadRuntime = React.useCallback(async (id: string): Promise<RuntimeState | null> => {
    const selectedGeneration = generation.current
    const request = ++runtimeSequence.current
    const current = () =>
      generation.current === selectedGeneration && runtimeSequence.current === request
    // A fresh review invalidates the previous runtime/plan immediately.
    // Failed or invalid readback must never leave a stale publish gate enabled.
    setRuntime(null)
    setRuntimePresentation(null)
    setPlan(null)
    setExecutionEnabled(false)
    resetRuntimeReviews()
    setRuntimeLoading(true)
    let status: Record<string, unknown>
    let preview: Record<string, unknown>
    let acceptingPresentation = true
    try {
      const data = await Promise.all([
        getJson(api + "/" + id + "/runtime").then(report => {
          const observed = parseRuntimeState(report.runtime)
          // Display only; authorization still requires the complete runtime and plan review.
          if (current() && acceptingPresentation) setRuntimePresentation(observed)
          return report
        }),
        getJson(api + "/" + id + "/plan"),
      ])
      status = data[0]
      preview = data[1]
    } catch (cause) {
      acceptingPresentation = false
      if (current()) { setRuntimePresentation(null); throw cause }
      return null
    } finally {
      if (current()) setRuntimeLoading(false)
    }
    if (!current()) return null
    if (!preview.plan ||
        typeof preview.plan !== "object" || Array.isArray(preview.plan))
      throw new Error("Invalid Node runtime report")
    const reviewedPlan = preview.plan as Record<string, unknown>
    // Browser permissions must be literal booleans, not truthy strings or objects.
    // Older read-only reports may omit "allowed"; those are never actionable.
    if ((reviewedPlan.allowed !== undefined && typeof reviewedPlan.allowed !== "boolean") ||
        (reviewedPlan.release !== undefined && reviewedPlan.release !== null &&
         (typeof reviewedPlan.release !== "string" ||
          !/^r-[a-f0-9]{32}$/.test(reviewedPlan.release))) ||
        (reviewedPlan.missingTools !== undefined &&
         (!Array.isArray(reviewedPlan.missingTools) ||
          !reviewedPlan.missingTools.every(item => typeof item === "string"))) ||
        (reviewedPlan.conflicts !== undefined &&
         (!Array.isArray(reviewedPlan.conflicts) ||
          !reviewedPlan.conflicts.every(item => typeof item === "string"))) ||
        (reviewedPlan.dependencyIssues !== undefined &&
         (!Array.isArray(reviewedPlan.dependencyIssues) ||
          !reviewedPlan.dependencyIssues.every(item => typeof item === "string"))) ||
        (reviewedPlan.reason !== undefined && typeof reviewedPlan.reason !== "string") ||
        (reviewedPlan.dependencyCount !== undefined && reviewedPlan.dependencyCount !== null &&
         (!Number.isSafeInteger(reviewedPlan.dependencyCount) ||
          (reviewedPlan.dependencyCount as number) < 0)) ||
        (reviewedPlan.nodeVersion !== undefined && reviewedPlan.nodeVersion !== null &&
         typeof reviewedPlan.nodeVersion !== "string") ||
        (reviewedPlan.npmVersion !== undefined && reviewedPlan.npmVersion !== null &&
         typeof reviewedPlan.npmVersion !== "string") ||
        (reviewedPlan.port !== undefined && reviewedPlan.port !== null &&
         (!Number.isSafeInteger(reviewedPlan.port) ||
          (reviewedPlan.port as number) < 1024 ||
          (reviewedPlan.port as number) > 65535)) ||
        (reviewedPlan.allowed === true &&
         (typeof reviewedPlan.release !== "string" ||
          !Array.isArray(reviewedPlan.missingTools) ||
          !Array.isArray(reviewedPlan.conflicts) ||
          typeof reviewedPlan.reason !== "string")))
      throw new Error("Invalid Node runtime plan")
    const observed = parseRuntimeState(status.runtime)
    setRuntime(observed)
    // Read-only legacy responses can omit lists; always give the renderer
    // complete, typed values so it never tries .length or spread on undefined.
    setPlan({
      release: (reviewedPlan.release as string | null | undefined) ?? null,
      port: (reviewedPlan.port as number | null | undefined) ?? null,
      missingTools: (reviewedPlan.missingTools as string[] | undefined) ?? [],
      nodeVersion: (reviewedPlan.nodeVersion as string | null | undefined) ?? null,
      npmVersion: (reviewedPlan.npmVersion as string | null | undefined) ?? null,
      conflicts: (reviewedPlan.conflicts as string[] | undefined) ?? [],
      dependencyIssues: (reviewedPlan.dependencyIssues as string[] | undefined) ?? [],
      dependencyCount: (reviewedPlan.dependencyCount as number | null | undefined) ?? null,
      allowed: reviewedPlan.allowed === true,
      reason: (reviewedPlan.reason as string | undefined) ?? "Plan not reviewed",
    })
    setExecutionEnabled(status.executionEnabled === true && preview.executionEnabled === true)
    return observed
  }, [getJson, resetRuntimeReviews])

  return {
    releases, releasesLoading, releasesChecked, releasesError,
    runtime, runtimePresentation, runtimeLoading, setRuntime, plan, setPlan,
    executionEnabled, setExecutionEnabled, beginInspection, loadReleases, loadRuntime,
  }
}
