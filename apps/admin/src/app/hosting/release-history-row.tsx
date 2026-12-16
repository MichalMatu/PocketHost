import type { ReactNode } from "react"

/** Shared release presentation; runtime owners retain action eligibility. */
export function ReleaseHistoryRow({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return <li className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
    <div className="min-w-0 flex-1 space-y-1 break-words">{children}</div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </li>
}
