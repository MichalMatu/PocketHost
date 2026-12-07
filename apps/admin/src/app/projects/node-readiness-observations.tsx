import { WorkspaceCard } from "@/components/project-workspace"
import type { NodeHealth } from "./node-project-client"
import { shortRelease } from "./node-project-display"

export type ReadinessObservation = NodeHealth & {
  checkedAt: string
  elapsedMs: number
}

const limit = 20

export function appendReadinessObservation(
  previous: ReadinessObservation[], observation: ReadinessObservation,
): ReadinessObservation[] {
  return [...previous.slice(-(limit - 1)), observation]
}

export function readinessObservationLabel(sample: NodeHealth): string {
  if (sample.state === "stopped") return "Stopped"
  if (sample.state === "not-provisioned") return "Not provisioned"
  if (sample.state !== "running" || sample.ready === null) return "Unverified"
  return sample.ready ? "Ready" : "Not ready"
}

/** Historical manual observations only, never inferred continuous availability. */
export function NodeReadinessObservations({ samples, standalone = false }: { samples: ReadinessObservation[]; standalone?: boolean }) {
  const count = (label: string) => samples.filter(sample => readinessObservationLabel(sample) === label).length
  const content = <>
    <p className="text-xs text-muted-foreground">
      Last 20 accepted manual checks in this view. Failed or invalidated checks are not observations.
      Check duration includes panel verification and network time; it is not application HTTP latency.
      No background monitoring or continuous uptime measurement.
    </p>
    {samples.length === 0 ? <p className="text-xs text-muted-foreground">No accepted observations yet.</p> : <>
      <p className="text-xs text-muted-foreground" aria-label="Readiness observation counts">
        Ready: {count("Ready")} · Not ready: {count("Not ready")} · Stopped: {count("Stopped")} ·
        Unverified: {count("Unverified")} · Not provisioned: {count("Not provisioned")}
      </p>
      <ul className="max-h-48 overflow-auto divide-y text-sm" aria-label="Manual readiness history">
        {[...samples].reverse().map((sample, index) => <li key={index} className="py-2">
          <p>{readinessObservationLabel(sample)} · {sample.elapsedMs} ms check</p>
          <p className="text-xs text-muted-foreground">
            {new Date(sample.checkedAt).toLocaleString()} · Release: {shortRelease(sample.release)}
          </p>
        </li>)}
      </ul>
    </>}
  </>
  if (standalone) return samples.length > 0
    ? <WorkspaceCard title="HTTP check history">{content}</WorkspaceCard> : null
  return <details className="space-y-2">
    <summary className="cursor-pointer text-sm font-medium">Readiness observations ({samples.length}/{limit})</summary>
    {content}
  </details>
}
