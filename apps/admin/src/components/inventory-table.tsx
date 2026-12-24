import { cn } from "cn"
import { Button } from "@/components/ui/button"

export const inventoryTableHeadClass = "sticky top-0 z-10 bg-background text-muted-foreground"
export const inventoryTableCellClass = "px-3 py-2 text-left font-medium"

/** Consistent header alignment and sort affordance across inventories. */
export function InventorySortButton({ label, active, descending, onClick, right = false, accessibleLabel }: {
  label: string
  active: boolean
  descending: boolean
  onClick: () => void
  right?: boolean
  accessibleLabel?: string
}) {
  return <Button type="button" variant="ghost" aria-label={accessibleLabel}
    className={cn("w-full px-0 font-medium", right ? "justify-end" : "justify-start")}
    onClick={onClick}>
    <span>{label}{active ? (descending ? " ↓" : " ↑") : ""}</span>
  </Button>
}
