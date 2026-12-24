import { ContentLoading } from "@/components/content-loading"

export function HostingLoading({ label, rows = 1, panel = false }: {
  label?: string
  rows?: number
  panel?: boolean
}) {
  return <ContentLoading data-hosting-loading="" label={label} rows={rows} panel={panel} />
}
