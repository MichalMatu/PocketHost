import type { ReactNode } from "react"
import { LoaderCircle } from "lucide-react"
import { cn } from "cn"
import { usePageReadPending } from "@/contexts/page-read-context"

/** Keep read feedback mounted; pending does not replace already verified content. */
export function RefreshStatus({ pending, error = false, pageRead = false, children, className }: {
  pending: boolean
  error?: boolean
  pageRead?: boolean
  children: ReactNode
  className?: string
}) {
  const hasPageIndicator = usePageReadPending(pageRead && pending)
  return <p data-refresh-status="" aria-busy={pending} role={error ? "alert" : "status"}
    className={cn("flex min-h-5 items-start gap-2 text-sm text-muted-foreground", error && "text-destructive", className)}>
    {children}
    {(!pageRead || !hasPageIndicator) && <LoaderCircle aria-hidden="true" className={cn("ml-auto mt-0.5 size-4 shrink-0", pending ? "motion-safe:animate-spin" : "invisible")} />}
  </p>
}
