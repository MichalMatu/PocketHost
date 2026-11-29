import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { RuntimeState } from "./node-project-client"
import { localEventTime, shortRelease } from "./node-project-display"

type Props = { history: RuntimeState["history"]; standalone?: boolean }

/** Read-only presentation of the latest eight verified runtime events. */
export function NodeRuntimeHistory({ history, standalone = false }: Props) {
  const [open, setOpen] = useState(false)
  if (history.length === 0) return null

  const events = (
      <ol className="space-y-1" aria-label="Node runtime history">
        {history.slice(-8).reverse().map((event, i) =>
          <li key={event.at + i}>
            <span className="text-muted-foreground">{localEventTime(event.at)}</span> · {event.action} ·
            <span title={event.release}> {shortRelease(event.release)}</span>
          </li>)}
      </ol>
  )
  if (standalone) return <Collapsible open={open} onOpenChange={setOpen} render={<Card />} data-slot="card" data-testid="node-history">
    <CardHeader>
      <CardTitle><h2>Runtime history ({Math.min(history.length, 8)})</h2></CardTitle>
      <CardAction>
        <CollapsibleTrigger render={<Button variant="outline" />}>
          <ChevronDown aria-hidden="true" />{open ? "Hide history" : "Show history"}
        </CollapsibleTrigger>
      </CardAction>
    </CardHeader>
    <CollapsibleContent render={<CardContent />} data-slot="card-content">{events}</CollapsibleContent>
  </Collapsible>
  return (
    <details data-testid="node-history" className="rounded-lg border p-3 text-xs">
      <summary className="cursor-pointer font-medium">Runtime history ({history.length})</summary>
      <div className="mt-2">{events}</div>
    </details>
  )
}
