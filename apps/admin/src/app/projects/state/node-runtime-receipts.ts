import type { Project } from "../node-project-client"

export type NodeRuntimeAction = "deploy" | "start" | "stop" | "restart" | "rollback"

export function matchesNodeRuntimeReply(value: unknown, expected: "running" | "stopped", release?: string | null) {
  const receipt = value as Record<string, unknown> | undefined
  return Boolean(receipt && typeof receipt === "object" && !Array.isArray(receipt) &&
    receipt.state === expected && (!release || receipt.activeRelease === release))
}

export function matchesNodeReadiness(value: unknown, release?: string | null) {
  const report = value as Record<string, unknown> | undefined
  return Boolean(report && report.state === "running" && report.release === release && report.ready === true)
}

export function expectedNodeRelease(
  action: NodeRuntimeAction,
  body: unknown,
  runtime: { activeRelease: string | null; previousGoodRelease: string | null } | null,
) {
  if (action === "deploy") return (body as { release: string }).release
  return action === "rollback" ? runtime?.previousGoodRelease : runtime?.activeRelease
}

export function matchesNodeObservedRuntime(
  runtime: { state: string; desired: string; activeRelease: string | null },
  expected: "running" | "stopped",
  release?: string | null,
) {
  return runtime.state === expected && runtime.desired === expected &&
    (!release || runtime.activeRelease === release)
}

/** Keep the same distinction between uncertain transport and unverified reply. */
export function nodeRuntimeUnconfirmedMessage(action: NodeRuntimeAction, phase: "result" | "response") {
  if (action === "start") return "Start not confirmed. Refresh this project to check its current state and local address before trying again."
  return phase === "result"
    ? "Node action result unconfirmed. Refresh runtime status before retrying."
    : "Node action response unverified. Refresh runtime status before retrying."
}

type NodeCatalogRevision = Pick<Project, "candidateRelease" | "previousCandidate" | "deploymentCount" | "state">
/** Scoped inspection evidence belongs only to the same verified catalog revision. */
export function nodeCatalogRevisionChanged(before: NodeCatalogRevision, after: NodeCatalogRevision) {
  return before.candidateRelease !== after.candidateRelease ||
    before.previousCandidate !== after.previousCandidate ||
    before.deploymentCount !== after.deploymentCount ||
    before.state !== after.state
}
