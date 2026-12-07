import type { ReactNode } from "react"

/** Diagnostic results remain visible; no content disclosure controls. */
export function DiagnosticSection({ title, children }: {
  title: string; count: number; children: ReactNode
}) {
  return <section aria-label={title} className="space-y-2 border-t pt-3">
    <h3 className="font-medium">{title}</h3>
    {children}
  </section>
}
