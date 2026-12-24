import type { NodeHealth } from "./node-project-client"

export type ReadinessObservation = NodeHealth & {
  checkedAt: string
  elapsedMs: number
}

export const readinessObservationLimit = 20

export function appendReadinessObservation(
  previous: ReadinessObservation[], observation: ReadinessObservation,
): ReadinessObservation[] {
  return [...previous.slice(-(readinessObservationLimit - 1)), observation]
}

export function readinessObservationLabel(sample: NodeHealth): string {
  if (sample.state === "stopped") return "Stopped"
  if (sample.state === "not-provisioned") return "Not provisioned"
  if (sample.state !== "running" || sample.ready === null) return "Unverified"
  return sample.ready ? "Ready" : "Not ready"
}
