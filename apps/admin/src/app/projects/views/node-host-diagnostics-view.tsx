import { usePageReadPending } from "@/contexts/page-read-context"
import * as React from "react"
import type { NodeProjectController } from "../state/use-node-project-controller"

/** Explicit diagnostics workspace read-only information, refreshed with the workspace. */
export function NodeHostDiagnosticsView({ controller, refreshVersion }: {
  controller: NodeProjectController; refreshVersion: number
}) {
  const {
    catalogState, checkTools, inspectRegistries, nodeTools, registries,
    toolchainStatus, registryStatus, toolchainError, registryError,
  } = controller
  usePageReadPending(catalogState === "ready" && (toolchainStatus === "loading" || registryStatus === "loading"))
  React.useEffect(() => {
    if (catalogState !== "ready") return
    let active = true
    void Promise.resolve().then(() => {
      if (active) return Promise.all([checkTools(), inspectRegistries()])
    })
    return () => { active = false }
  }, [catalogState, checkTools, inspectRegistries, refreshVersion])

  if (catalogState !== "ready") return null
  return <div className="space-y-1 text-sm text-muted-foreground" aria-label="Node hosting status">
    <p role="status">
      {toolchainStatus === "error" ? toolchainError :
        toolchainStatus !== "ready" || !nodeTools ? "Checking Node tools…" :
        "Node: " + (nodeTools.nodeVersion ? "available" : "not detected") +
        " · npm: " + (nodeTools.npmVersion ?? "not detected")}
    </p>
    <p role="status">
      {registryStatus === "error" ? registryError :
        registryStatus !== "ready" || !registries ? "Checking hosting registries…" :
        "Registry: " + registries.modules + " modules · " + registries.services + " services"}
    </p>
  </div>
}
