import type { ReactNode } from "react"
import { WorkspaceCard } from "@/components/project-workspace"
import { NodeFeedback } from "./node-feedback"
import { Button } from "@/components/ui/button"
import { api, type RollbackPreflight } from "../node-project-client"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeRecoveryView({ controller, standalone = false, approval }: {
  controller: SelectedNodeController; standalone?: boolean; approval?: ReactNode
}) {
  const { busy, ownerAuthorized, runtime, action, setRollbackPreflight, getJson, selected, setMessage, approved, executionEnabled, rollbackPreflight, runRuntimeAction } = controller
  const content = <>
                    <div className="flex flex-wrap gap-2">
                    <Button variant="outline" disabled={busy || !ownerAuthorized || !runtime?.previousGoodRelease}
                      onClick={() => action(async () => {
                        setRollbackPreflight(null)
                        const target = runtime?.previousGoodRelease
                        if (!target) throw new Error("No previous Node release to review")
                        const data = await getJson(api + "/" + selected.id + "/rollback-preview")
                        const reviewed = data.rollbackPreview as Partial<RollbackPreflight> | undefined
                        if (!reviewed ||
                            reviewed.release !== target ||
                            typeof reviewed.allowed !== "boolean" ||
                            ![
                              "previous-release-verified", "release-already-active",
                              "owned-process-identity-unknown",
                              "rollback-dependencies-or-build-unverified",
                              "rollback-toolchain-blocked", "rollback-source-syntax-invalid",
                              "rollback-release-not-verifiable",
                            ].includes(reviewed.reason ?? "") ||
                            reviewed.allowed !== (reviewed.reason === "previous-release-verified"))
                          throw new Error("Invalid Node rollback review")
                        setRollbackPreflight(reviewed as RollbackPreflight)
                        setMessage(reviewed.allowed
                          ? "Previous Node release verified for explicit rollback."
                          : "Rollback target is not safely recoverable.")
                      })}>Review rollback target</Button>
                    <Button variant="outline" disabled={busy || !ownerAuthorized || !approved || !executionEnabled ||
                      !runtime?.previousGoodRelease || runtime.state === "unknown" ||
                      (rollbackPreflight !== null &&
                        (!rollbackPreflight.allowed ||
                          rollbackPreflight.release !== runtime.previousGoodRelease))}
                      onClick={() => action(async () => {
                        await runRuntimeAction(selected.id, "rollback", { approved: true },
                          "Previous verified Node release restored by host.")
                      })}>Rollback active release</Button>
                    </div>
    {rollbackPreflight && <p className="text-muted-foreground text-xs"
                    aria-label="Node rollback preflight">
                    Rollback to {rollbackPreflight.release ?? "none"}:
                    {rollbackPreflight.allowed ? " verified" : " blocked"} · {rollbackPreflight.reason}.
                  </p>}
  </>
  if (standalone) return <WorkspaceCard title="Rollback">
    {runtime?.previousGoodRelease ? <>{approval}{content}</> : <p className="text-muted-foreground">No previous verified release to roll back to.</p>}
    <NodeFeedback controller={controller} showDiagnostics={false} scope="rollback" />
  </WorkspaceCard>
  return <details data-testid="node-recovery" className="rounded-lg border p-3">
    <summary className="cursor-pointer text-sm font-medium">Maintenance &amp; rollback</summary>
    <div className="mt-3 space-y-3">{content}</div>
  </details>
}
