import { WorkspaceCard } from "@/components/project-workspace"
import { HostingLoading } from "@/components/hosting-loading"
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
  if (standalone) return <WorkspaceCard title="Technical details">
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      {[
        ["Device loopback", runtime?.port ? `http://127.0.0.1:${runtime.port}/` : "Not assigned"],
        ["Node.js version", plan?.nodeVersion ?? "Not verified"],
        ["npm version", plan?.npmVersion ?? "Not verified"],
        ["Staged candidate", plan?.reason?.replaceAll("-", " ") ?? "Not checked"],
        ["Previous good release", shortRelease(runtime?.previousGoodRelease)],
        ["Desired runtime state", runtime?.desired ?? "Unknown"],
        ["Health policy", runtime?.healthDecision?.reason?.replaceAll("-", " ") ?? "Not checked"],
      ].map(([label, value]) => <div key={label} className="min-w-0 space-y-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="break-words font-medium">{value}</dd>
      </div>)}
    </dl>
    <p className="text-xs text-muted-foreground">Loopback is device-only. No automatic restart is authorized.</p>
    <NodeBuildObservation buildReview={buildReview} />
    <NodeDependencyObservation dependencyReview={dependencyReview} />
  </WorkspaceCard>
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

export function NodeDependencyInventory({ dependencyReview, stable = false, pending = false }: {
  dependencyReview: DependencyReview | null; stable?: boolean; pending?: boolean
}) {
  if (!dependencyReview && !stable) return null
  return <section className="space-y-2" aria-label="Declared dependency inventory" aria-busy={pending}>
    <h3 className="text-sm font-medium">Declared dependencies</h3>
    <div className={stable ? "h-40 overflow-auto" : "max-h-48 overflow-auto"}>
      {!dependencyReview ? pending ? <HostingLoading label="Reading dependencies…" rows={2} /> :
        <p className="text-sm text-muted-foreground">Dependency inventory unavailable.</p> :
        dependencyReview.rows === undefined ? <p className="text-sm">Dependency inventory unavailable.</p> :
        dependencyReview.rows.length === 0 ? <p className="text-sm">No declared dependencies.</p> :
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Declared and locked candidate versions, not installed versions.</caption>
          <thead><tr className="border-b text-muted-foreground">
            <th scope="col" className="py-2 font-medium">Package</th>
            <th scope="col" className="py-2 font-medium">Required</th>
            <th scope="col" className="py-2 font-medium">Locked</th>
            <th scope="col" className="py-2 font-medium">Type</th>
          </tr></thead>
          <tbody>{dependencyReview.rows.map(row => <tr key={row.kind + ":" + row.name} className="border-b">
            <th scope="row" className="py-2 font-medium break-all">{row.name}</th>
            <td className="py-2 break-all">{row.declared}</td>
            <td className="py-2 break-all">{row.locked ?? "not recorded"}</td>
            <td className="py-2">{row.kind}</td>
          </tr>)}</tbody>
        </table>}
    </div>
    <p className="text-xs text-muted-foreground">Lockfile versions, not installed versions.</p>
  </section>
}
