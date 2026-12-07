import { Cpu } from "lucide-react"
import { cn } from "cn"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

function metricValue(value: string | null, loading: boolean) {
  return loading
    ? <Skeleton aria-label="Loading" className="h-6 w-28 max-w-full animate-none" />
    : <span className="block break-words leading-6">{value}</span>
}

export function SummaryCard({ title, value, detail, icon: Icon, loading, className }: {
  title: string
  value: string | null
  detail: string
  icon: typeof Cpu
  loading: boolean
  className?: string
}) {
  if (!loading && value === null) return null
  return (
    <Card size="sm" className={cn("min-w-0", className)}>
      <CardHeader>
        <CardDescription className="flex items-start gap-1.5">
          <Icon className="mt-0.5 size-4 shrink-0" />{title}
        </CardDescription>
        <CardTitle className="break-words text-lg tabular-nums sm:text-2xl">{metricValue(value, loading)}</CardTitle>
        {detail && <CardDescription className="text-xs">{detail}</CardDescription>}
      </CardHeader>
    </Card>
  )
}
