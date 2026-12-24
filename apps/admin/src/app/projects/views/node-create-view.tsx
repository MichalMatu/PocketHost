import { useEffect, useRef, type ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { createNodeProject } from "../actions/node-catalog-actions"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function NodeCreateView({ controller, standalone = false, onCreated, onBack, backLabel = "Applications", feedback, guided = false, suggestedName }: {
  controller: NodeProjectController; standalone?: boolean; onCreated?: (id: string) => void
  onBack?: () => void; backLabel?: string; feedback?: ReactNode; guided?: boolean; suggestedName?: string
}) {
  const { name, setName, busy, createPhase, ownerAuthorized, catalogState, creatingRef, actionInFlight, action } = controller
  const suggested = useRef(false)
  useEffect(() => {
    if (!guided || !suggestedName || suggested.current) return
    suggested.current = true
    if (!name.trim()) setName(suggestedName)
  }, [guided, suggestedName, name, setName])
  const content = <>
        {feedback}
        {standalone && <p className="text-sm text-muted-foreground">{guided ? "Step 2 of 4 · Name your project. The selected repository will be prepared next." : "Create a draft, then choose its source. Nothing starts yet."}</p>}
        <div className={standalone ? "flex flex-col gap-4" : "flex flex-wrap items-end gap-3"}>
        <label className={standalone ? "grid min-w-0 flex-1 gap-1 text-sm" : "grid min-w-52 gap-1 text-sm"}>Project name
          <Input aria-label="Project name" value={name} maxLength={60} onChange={event => setName(event.target.value)} />
        </label>
        <Button className={standalone ? "self-end w-full sm:w-auto " + pageActionClass : undefined} disabled={busy || createPhase === "unknown" || createPhase === "pending" ||
          !ownerAuthorized || catalogState !== "ready" || name.trim().length < 2}
          onClick={() => {
            if (creatingRef.current || actionInFlight.current || createPhase === "unknown") return
            creatingRef.current = true
            action(async () => {
              await createNodeProject(controller, onCreated)
            })
          }}>{guided ? "Create draft and continue" : "Create project"}</Button>
        </div>
        {createPhase === "pending" && <p role="status" className="text-sm text-muted-foreground">
          Creating project… Do not submit again while the host processes this request.
        </p>}
        {createPhase === "confirmed" && <p role="status" className="text-sm text-muted-foreground">
          Project identity verified in the refreshed catalog.
        </p>}
        {createPhase === "rejected" && <p role="status" className="text-sm text-destructive">
          Project name was rejected. Correct the name before trying again.
        </p>}
        {createPhase === "unknown" && <p role="alert" className="text-sm text-destructive">
          {standalone ? "This application may already exist. Check applications before trying again." :
            "The host may have created this project. Use Refresh above to inspect the catalog; do not resubmit yet."}
        </p>}
  </>
  if (standalone) return (
    <Card role="region" aria-labelledby="node-create-heading">
      <CardHeader>
        <CardTitle><h2 id="node-create-heading">{guided ? "Configure project" : "Create Node.js project"}</h2></CardTitle>
        {onBack && <CardAction><Button variant="outline" className={pageActionClass} disabled={busy} onClick={onBack}>
          <ArrowLeft aria-hidden="true" />{backLabel}
        </Button></CardAction>}
      </CardHeader>
      <CardContent className="space-y-4">{content}</CardContent>
    </Card>
  )
  return (
    <details data-testid="node-create-panel" className="rounded-xl border bg-card text-card-foreground">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
        Create Node.js project <span className="ml-2 text-xs font-normal text-muted-foreground">New application</span>
      </summary>
      <div className="space-y-3 border-t px-4 py-4">{content}</div>
    </details>
  )
}
