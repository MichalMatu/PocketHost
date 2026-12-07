import { ProjectLogOutput } from "@/components/project-log-output"
import { RefreshStatus } from "@/components/refresh-status"

type Props = {
  lines: string[]
  loading: boolean
  error: string | null
  checked: boolean
}

/** Source-preserving, read-only feedback for one owned Node project's runit logs. */
export function NodeProjectLogFeedback({ lines, loading, error, checked }: Props) {
  return <>
    <RefreshStatus pageRead pending={loading || (!checked && !error)} error={Boolean(error)} className={!error && lines.length > 0 ? "sr-only" : undefined}>
      {error ?? (loading ? <span className="sr-only">Reading Node logs for selected project…</span> :
        !checked ? <span className="sr-only">Loading logs…</span> : lines.length === 0 ?
          "No owned Node runtime log lines in this snapshot." : "Project log output.")}
    </RefreshStatus>
    {!error && lines.length > 0 && (
      <ProjectLogOutput label="Node runit logs">{lines.join("\n")}</ProjectLogOutput>
    )}
  </>
}
