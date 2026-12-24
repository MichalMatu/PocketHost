import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { RuntimeState } from "./node-project-client"
import { localEventTime, shortRelease } from "./node-project-display"

type Props = { history: RuntimeState["history"]; standalone?: boolean }

/** Read-only presentation of the latest eight verified runtime events. */
export function NodeRuntimeHistory({ history, standalone = false }: Props) {
  if (history.length === 0) return null

  const events = (
      <ol className="max-h-48 space-y-1 overflow-auto text-sm" aria-label="Node runtime history">
        {history.slice(-8).reverse().map((event, i) =>
          <li key={event.at + i} className="flex flex-wrap justify-between gap-2 border-b py-1">
            <span>{event.action} · <span title={event.release}>{shortRelease(event.release)}</span></span>
            <time dateTime={event.at} className="text-muted-foreground">{localEventTime(event.at)}</time>
          </li>)}
      </ol>
  )
  if (standalone) return <Card data-testid="node-history">
    <CardHeader>
      <CardTitle><h2>Runtime history ({Math.min(history.length, 8)})</h2></CardTitle>
    </CardHeader>
    <CardContent>{events}</CardContent>
  </Card>
  return (
    <details data-testid="node-history" className="rounded-lg border p-3 text-xs">
      <summary className="cursor-pointer font-medium">Runtime history ({history.length})</summary>
      <div className="mt-2">{events}</div>
    </details>
  )
}
