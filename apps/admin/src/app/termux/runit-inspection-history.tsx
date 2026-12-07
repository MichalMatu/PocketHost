import type { RunitHealth } from "./runit-health-contract"

export type WorkerInspection = {
  observed: RunitHealth["observed"]
  process: RunitHealth["process"]["status"]
  heartbeat: RunitHealth["heartbeat"]["status"]
  checkedAt: string
  elapsedMs: number
}

export type WorkerInspectionHistory = { name: string; samples: WorkerInspection[] }
const limit = 20

export function appendWorkerInspection(
  previous: WorkerInspectionHistory | null, health: RunitHealth, elapsedMs: number,
): WorkerInspectionHistory {
  const sample: WorkerInspection = {
    observed: health.observed, process: health.process.status, heartbeat: health.heartbeat.status,
    checkedAt: health.checkedAt, elapsedMs,
  }
  return { name: health.name, samples: [
    ...(previous?.name === health.name ? previous.samples.slice(-(limit - 1)) : []), sample,
  ] }
}

export function RunitInspectionHistory({ samples }: { samples: WorkerInspection[] }) {
  const count = (state: WorkerInspection["observed"]) => samples.filter(sample => sample.observed === state).length
  return <details className="space-y-2">
    <summary className="cursor-pointer text-sm font-medium">Worker inspections ({samples.length}/{limit})</summary>
    <p className="text-xs text-muted-foreground">
      Last 20 accepted manual inspections of the same worker in this view.
      Inventory refresh or worker change clears history. Check duration includes panel verification and network time.
      No continuous uptime or application readiness measurement.
    </p>
    <p className="text-xs text-muted-foreground" aria-label="Worker inspection counts">
      Running: {count("running")} · Stopped: {count("stopped")} · Unknown: {count("unknown")}
    </p>
    <ul className="max-h-48 overflow-auto divide-y text-sm" aria-label="Manual worker inspection history">
      {[...samples].reverse().map((sample, index) => <li key={index} className="py-2">
        <p>Runit: {sample.observed} · Process: {sample.process} · Heartbeat: {sample.heartbeat}</p>
        <p className="text-xs text-muted-foreground">{new Date(sample.checkedAt).toLocaleString()} · {sample.elapsedMs} ms check</p>
      </li>)}
    </ul>
  </details>
}
