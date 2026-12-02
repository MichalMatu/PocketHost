import type { ReactNode } from "react"
import { Link } from "react-router-dom"

import { pageActionClass } from "@/components/layouts/standard-page-layout"
import { HostingProjectRow } from "@/components/hosting-project-row"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function InventoryCard({ headingId, title, status, statusLabel, loading, manageTo, manageLabel, children }: {
  headingId: string
  title: string
  status: string
  statusLabel: string
  loading: boolean
  manageTo: string
  manageLabel: string
  children?: ReactNode
}) {
  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader>
        <CardTitle><h2 id={headingId}>{title}</h2></CardTitle>
        <CardDescription role="status" aria-label={statusLabel} aria-busy={loading}>{status}</CardDescription>
        <CardAction>
          <Link to={manageTo} aria-label={manageLabel} className={buttonVariants({ variant: "outline", className: pageActionClass })}>Manage</Link>
        </CardAction>
      </CardHeader>
      {children && <CardContent>{children}</CardContent>}
    </Card>
  )
}

export function InventoryList({ children }: { children: ReactNode }) {
  return <ul className="divide-y">{children}</ul>
}

export function InventoryRow({ name, to, state, logsTo, children, details }: {
  name: string
  to: string
  state: string
  logsTo?: string
  children: ReactNode
  details?: ReactNode
}) {
  return (
    <li>
      <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <HostingProjectRow name={name} to={to} status={state}
          statusVariant={state === "unknown" ? "destructive" : state === "running" ? "secondary" : "outline"}
          metadata={children} />
      </div>
      {logsTo && <Link to={logsTo} className={buttonVariants({ variant: "ghost", className: pageActionClass })}>Logs</Link>}
      </div>
      {details && <div className="px-3 pb-3">{details}</div>}
    </li>
  )
}
