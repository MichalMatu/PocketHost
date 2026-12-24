import { useId, type ReactNode } from "react"
import { ChevronRight } from "lucide-react"
import { Link } from "react-router-dom"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"

type RowContent = {
  name: string
  status: string
  statusVariant?: "secondary" | "outline" | "destructive"
  metadata?: ReactNode
  accessory?: ReactNode
}
type RowAction = { to: string; onSelect?: never; selected?: never; disabled?: never }
  | { to?: never; onSelect: () => void; selected: boolean; disabled: boolean }

const rowClass = "h-auto min-h-14 w-full min-w-0 justify-start gap-3 px-3 py-2 text-left whitespace-normal"

export function HostingProjectRow({ name, status, statusVariant = "secondary", metadata, accessory, ...action }: RowContent & RowAction) {
  const description = useId()
  const content = <>
    <span className="min-w-0 flex-1 space-y-1">
      <span className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 break-all font-medium">{name}</span>
        <Badge variant={statusVariant}>{status}</Badge>
      </span>
      {metadata && <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">{metadata}</span>}
    </span>
    {!accessory && <ChevronRight aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />}
  </>
  // Keep native navigation links and guarded selection buttons semantically distinct.
  // Their shared layout is identical, and status remains accessible separately.
  const body = <span id={description} className="flex min-w-0 flex-1 items-center gap-3">{content}</span>
  const controlClass = cn(rowClass, accessory && "pr-10")
  const control = action.to !== undefined
    ? <Link to={action.to} aria-label={name}
        aria-describedby={description} data-hosting-project-row="" className={cn(buttonVariants({ variant: "ghost" }), controlClass)}>{body}</Link>
    : <Button variant="ghost" className={controlClass} aria-label={name} aria-describedby={description}
        data-hosting-project-row="" aria-pressed={action.selected} disabled={action.disabled} onClick={action.onSelect}>{body}</Button>
  if (!accessory) return control
  return <div className="relative">
    {control}
    {accessory}
    <ChevronRight aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
  </div>
}
