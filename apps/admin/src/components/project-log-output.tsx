/** Literal, bounded project log output. Never interprets log text as markup. */
export function ProjectLogOutput({ label, children }: { label: string; children: string }) {
  return <pre aria-label={label} className="max-h-96 min-w-0 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{children}</pre>
}
