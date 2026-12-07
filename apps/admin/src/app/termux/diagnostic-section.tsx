import type { ReactNode } from "react"

/** Keep short diagnostic results visible; collapse only longer collections. */
export function DiagnosticSection({ title, count, children }: {
  title: string; count: number; children: ReactNode
}) {
  const spacing = "space-y-2 border-t pt-3"
  return count > 4
    ? <details className={spacing}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      {children}
    </details>
    : <section aria-label={title} className={spacing}>
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
}
