import * as React from "react"
import type { Project } from "../node-project-client"
import { beginNodeCreateIntent, clearNodeCreateIntent, matchesRecoveredNode, readNodeCreateIntent, type NodeCreateIntent } from "./node-create-intent"
export function useNodeCreateRecovery(verifiedCatalog: React.RefObject<Project[]>, projects: Project[], requestedProject: string | null, knownRouteProject: boolean, ownerAuthorized: boolean) {
  const [createIntent, setCreateIntent] = React.useState(readNodeCreateIntent)
  const [name, setName] = React.useState(() => createIntent?.name ?? "")
  const [createPhase, setCreatePhase] = React.useState<"idle" | "pending" | "confirmed" | "rejected" | "unknown">(() => createIntent ? "unknown" : "idle")
  const creatingRef = React.useRef(false)
  const beginCreateIntent = (submittedName: string) => {
    const intent = beginNodeCreateIntent(submittedName, verifiedCatalog.current)
    setCreateIntent(intent ?? readNodeCreateIntent())
    return intent
  }
  const finishCreateIntent = React.useCallback((intent: NodeCreateIntent) => {
    if (!clearNodeCreateIntent(intent)) return false
    setCreateIntent(null)
    return true
  }, [])
  const reconcileCreateIntent = (catalog: Project[]) => {
    const intent = readNodeCreateIntent()
    if (!intent) return true
    if (catalog !== verifiedCatalog.current || !ownerAuthorized ||
        catalog.some(project => matchesRecoveredNode(intent, project))) return false
    return finishCreateIntent(intent)
  }
  React.useEffect(() => {
    if (!createIntent || !knownRouteProject || !ownerAuthorized) return
    const recovered = projects.find(project => project.id === requestedProject && matchesRecoveredNode(createIntent, project))
    // The operator opened a matching newly observed draft from the verified catalog.
    if (recovered && finishCreateIntent(createIntent)) {
      setName("")
      setCreatePhase("idle")
    }
  }, [createIntent, knownRouteProject, ownerAuthorized, requestedProject, projects, finishCreateIntent])
  return { name, setName, createPhase, setCreatePhase, creatingRef, beginCreateIntent, finishCreateIntent, reconcileCreateIntent }
}
