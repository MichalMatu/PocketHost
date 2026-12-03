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

/** Bound real inventories without stretching an empty or failed result to the viewport. */
export const inventoryViewportClass = "max-h-[min(65vh,32rem)] overflow-auto rounded-lg border"

export function InventoryPlaceholder({ pending, unavailable }: {
  pending: boolean
  unavailable?: ReactNode
}) {
  return <div data-inventory-placeholder="" aria-busy={pending} className={cn("rounded-lg border p-3", pending && !unavailable && "min-h-36")}>
    {unavailable ?? (pending ? <ContentLoading rows={2} /> : null)}
  </div>
}
