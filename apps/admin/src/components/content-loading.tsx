import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "cn"
import type { ComponentProps, ReactNode } from "react"

/** One quiet loading treatment for lists, cards and bounded inventory viewports. */
export function ContentLoading({ label, rows = 1, panel = false, className, ...props }: {
  label?: string
  rows?: number
  panel?: boolean
  className?: string
} & Omit<ComponentProps<"div">, "children" | "role">) {
  return <div {...props} data-content-loading="" role={label ? "status" : undefined}
    aria-hidden={label ? undefined : true} aria-busy={label ? true : undefined}
    className={cn("space-y-2", className)}>
    {label && <span className="sr-only">{label}</span>}
    {Array.from({ length: Math.max(1, Math.min(rows, 8)) }, (_, i) =>
      <Skeleton key={i} className={panel ? "h-40 animate-none" : "h-14 animate-none"} />)}
  </div>
}

/** Reserve the same bounded list viewport for initial loading, content or failure. */
export const inventoryViewportClass = "h-[min(65vh,32rem)] min-h-48 overflow-auto rounded-lg border"

export function InventoryPlaceholder({ pending, unavailable }: {
  pending: boolean
  unavailable?: ReactNode
}) {
  return <div data-inventory-placeholder="" className={cn(inventoryViewportClass, "p-3")}>
    {unavailable ?? (pending ? <ContentLoading rows={6} /> : null)}
  </div>
}
