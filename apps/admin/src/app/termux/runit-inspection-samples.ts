import type { RunitHealth } from "./runit-health-contract"

export type WorkerInspection = {
  observed: RunitHealth["observed"]
  process: RunitHealth["process"]["status"]
  heartbeat: RunitHealth["heartbeat"]["status"]
  checkedAt: string
  elapsedMs: number
}

export type WorkerInspectionHistory = { name: string; samples: WorkerInspection[] }
export const workerInspectionLimit = 20

export function appendWorkerInspection(
  previous: WorkerInspectionHistory | null, health: RunitHealth, elapsedMs: number,
): WorkerInspectionHistory {
  const sample: WorkerInspection = {
    observed: health.observed, process: health.process.status, heartbeat: health.heartbeat.status,
    checkedAt: health.checkedAt, elapsedMs,
  }
  return { name: health.name, samples: [
    ...(previous?.name === health.name ? previous.samples.slice(-(workerInspectionLimit - 1)) : []), sample,
  ] }
}
