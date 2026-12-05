import { WorkspaceCard } from "@/components/project-workspace"
import type {
  RuntimeState,
  RuntimePlan,
  BuildReview,
  DependencyReview,
} from "./node-project-client"
import { shortRelease } from "./node-project-display"

type Props = {
  standalone?: boolean
  runtime: RuntimeState | null
  plan: RuntimePlan | null
  buildReview: BuildReview | null
  dependencyReview: DependencyReview | null
}

/** Presentation only: technical readback and review details remain collapsed by default. */
export function NodeRuntimeDetails({ runtime, plan, buildReview, dependencyReview, standalone = false }: Props) {
  const content = <div className="space-y-2 text-muted-foreground">
        <p aria-label="Node local address" className="text-sm">
          Device loopback: {runtime?.port ? `http://127.0.0.1:${runtime.port}/` : "not assigned"}.
          Not a public or directly reachable LAN URL.
        </p>
        <p className="text-sm">Staged candidate plan: {plan?.reason ?? "not checked"} · Dependencies: {plan?.dependencyCount ?? "unknown"} · Port: {runtime?.port ?? "not allocated"} · Node: {plan?.nodeVersion ?? "unknown"} · npm: {plan?.npmVersion ?? "unknown"}</p>
        <NodeBuildObservation buildReview={buildReview} />
        <NodeDependencyObservation dependencyReview={dependencyReview} />
        <p className="text-sm">Last: <span title={runtime?.lastGoodRelease ?? undefined}>{shortRelease(runtime?.lastGoodRelease)}</span> · Previous: <span title={runtime?.previousGoodRelease ?? undefined}>{shortRelease(runtime?.previousGoodRelease)}</span> · Desired: {runtime?.desired ?? "unknown"}</p>
        <p className="text-muted-foreground text-xs">Health policy (read-only): {runtime?.healthDecision?.reason ?? "not checked"}.
          No automatic restart is authorized.
        </p>
  </div>
  if (standalone) return <WorkspaceCard title="Technical details">{content}</WorkspaceCard>
  return <details data-testid="node-runtime-details" className="rounded-lg border px-3 py-2 text-xs">
    <summary className="cursor-pointer font-medium">Technical details</summary>
    <div className="mt-2">{content}</div>
  </details>
}

export function NodeBuildObservation({ buildReview }: { buildReview: BuildReview | null }) {
  return buildReview ? <p className="text-muted-foreground text-xs"
          aria-label="Node build setup">
          Build: {buildReview.status} · Script: {buildReview.script ?? "not required"} ·
          Dependencies prepared: {String(buildReview.dependenciesPrepared)} ·
          Artifact verified: {String(buildReview.artifactVerified)} ·
          {buildReview.artifact && <>
            Files: {buildReview.artifact.files.join(", ") || "none"}
            {buildReview.artifact.truncated ? " (more files)" : ""} ·
            Size: {buildReview.artifact.bytes} bytes ·
          </>}
          Blockers: {buildReview.blockers.length ? buildReview.blockers.join(", ") : "none"}
        </p> : null
}

export function NodeDependencyObservation({ dependencyReview }: { dependencyReview: DependencyReview | null }) {
  return dependencyReview ? <p className="text-muted-foreground text-xs"
          aria-label="Node dependency setup">
          Setup: {dependencyReview.status} · Dependencies: {dependencyReview.dependencyCount} ·
          Install: {dependencyReview.installRequired ? dependencyReview.installCommand?.join(" ") : "not required"} ·
          Build: {dependencyReview.buildRequired ? dependencyReview.buildCommand?.join(" ") : "not required"} ·
          Blockers: {dependencyReview.blockers.length ? dependencyReview.blockers.join(", ") : "none"} ·
          {dependencyReview.status === "prepared"
            ? " Installed package bytes verified; no npm command executed during this review."
            : " Not executed; installation/build requires separate approval."}
        </p> : null
}

export function NodeDependencyInventory({ dependencyReview }: { dependencyReview: DependencyReview | null }) {
  if (!dependencyReview) return null
  return <details>
    <summary className="cursor-pointer text-sm font-medium">Declared dependencies</summary>
    <p className="text-xs text-muted-foreground">Candidate {shortRelease(dependencyReview.release)} · Lockfile versions, not installed versions.</p>
    {dependencyReview.rows === undefined ? <p className="text-sm">Dependency inventory unavailable.</p> :
      dependencyReview.rows.length === 0 ? <p className="text-sm">No declared dependencies.</p> :
        <ul className="max-h-48 overflow-auto divide-y text-sm" aria-label="Declared dependency inventory">
          {dependencyReview.rows.map(row => <li key={row.kind + ":" + row.name} className="py-2 break-all">
            <p className="font-medium">{row.name} · {row.kind}</p>
            <p className="text-muted-foreground">Declared: {row.declared} · Locked: {row.locked ?? "not recorded"}</p>
          </li>)}
        </ul>}
  </details>
}
