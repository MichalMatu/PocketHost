import { useState } from "react"
import { parseNodeHealth } from "./node-project-client"
import { appendReadinessObservation, type ReadinessObservation } from "./node-readiness-observations"
import type { SelectedNodeController } from "./state/use-node-project-controller"

/** One explicit owned HTTP check; no automatic health polling or mutation. */
export function useNodeReadiness(controller: SelectedNodeController) {
  const { selected, runtime, action, setHealth, readScoped, invalidateRead, beginInspection, resetLogs, setApproved, setPreview } = controller
  const [checking, setChecking] = useState(false)
  const [history, setHistory] = useState<{ projectId: string; samples: ReadinessObservation[] } | null>(null)
  const samples = history?.projectId === selected.id ? history.samples : []
  const verify = () => action(async () => {
    // Keep the result slot mounted without presenting a stale readiness result.
    setChecking(true)
    setHealth(null)
    const started = performance.now()
    try {
      const response = await readScoped(selected.id, "health")
      if (!response) return
      const observed = parseNodeHealth(response.health)
      // A host may have switched releases or stopped since the last
      // runtime read. Any changed state or release invalidates the
      // old plan, even when readiness was not probed.
      const runtimeChanged = runtime !== null && (
        observed.release !== runtime.activeRelease ||
        observed.state !== runtime.state
      )
      if (runtimeChanged ||
          (observed.ready === true && runtime?.state !== "running")) {
        invalidateRead()
        beginInspection()
        resetLogs()
        setApproved(false)
        setPreview(null)
        throw new Error("Node runtime changed since review. Inspect runtime again before acting.")
      }
      setHealth(observed)
      const sample = { ...observed, checkedAt: new Date().toISOString(), elapsedMs: Math.max(0, Math.round(performance.now() - started)) }
      setHistory(previous => ({ projectId: selected.id, samples: appendReadinessObservation(
        previous?.projectId === selected.id ? previous.samples : [], sample,
      ) }))
    } finally { setChecking(false) }
  })
  return { checking, samples, verify }
}
