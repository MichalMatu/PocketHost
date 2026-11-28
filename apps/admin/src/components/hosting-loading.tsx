import { Skeleton } from "@/components/ui/skeleton"

export function HostingLoading({ label, rows = 1, panel = false }: {
  label?: string
  rows?: number
  panel?: boolean
}) {
  return <div data-hosting-loading="" role={label ? "status" : undefined} aria-hidden={label ? undefined : true}
    aria-busy={label ? true : undefined} className="space-y-2">
    {label && <span className="sr-only">{label}</span>}
    {Array.from({ length: Math.max(1, Math.min(rows, 8)) }, (_, i) =>
      <Skeleton key={i} className={panel ? "h-40 animate-none" : "h-14 animate-none"} />)}
  </div>
}
