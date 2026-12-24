import * as React from "react"
import { api } from "./node-project-client"

type ReadJson = (url: string) => Promise<Record<string, unknown>>

/** Keep original log lines and discard responses from a superseded selection. */
export function useNodeProjectLogs(getJson: ReadJson) {
  const [logLines, setLogLines] = React.useState<string[]>([])
  const [logsLoading, setLogsLoading] = React.useState(false)
  const [logsError, setLogsError] = React.useState<string | null>(null)
  const [logsChecked, setLogsChecked] = React.useState(false)
  const generation = React.useRef(0)
  const snapshotProject = React.useRef<string | null>(null)

  const resetLogs = React.useCallback(() => {
    generation.current += 1
    snapshotProject.current = null
    setLogLines([])
    setLogsLoading(false)
    setLogsError(null)
    setLogsChecked(false)
  }, [])

  React.useEffect(() => () => { generation.current += 1 }, [])

  const loadLogs = React.useCallback(async (id: string): Promise<boolean> => {
    const request = ++generation.current
    // Keep only the previous verified snapshot of this same project during a read.
    // Selection/revision invalidation and failed readback still discard the snapshot.
    if (snapshotProject.current !== id) {
      snapshotProject.current = null
      setLogLines([])
    }
    setLogsLoading(true)
    setLogsError(null)
    setLogsChecked(false)
    try {
      const response = await getJson(api + "/" + id + "/logs")
      if (request !== generation.current) return false
      const logs = response.logs as { lines?: unknown } | undefined
      // The owned runit reader returns at most 100 original lines, each
      // capped at 240 characters. Reject inconsistent responses rather than
      // silently trimming or rendering an unbounded log snapshot.
      if (!Array.isArray(logs?.lines) || logs.lines.length > 100 ||
          !logs.lines.every(x => typeof x === "string" && x.length <= 240))
        throw new Error("Invalid bounded service logs")
      snapshotProject.current = id
      setLogLines(logs.lines as string[])
      setLogsChecked(true)
      return true
    } catch (error) {
      if (request !== generation.current) return false
      snapshotProject.current = null
      setLogLines([])
      setLogsError("Node logs unavailable for this project. Use Refresh to retry.")
      throw error
    } finally {
      if (request === generation.current) setLogsLoading(false)
    }
  }, [getJson])

  return { logLines, logsLoading, logsError, logsChecked, resetLogs, loadLogs }
}
