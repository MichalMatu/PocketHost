import {
  PythonRequestError, readPythonCatalog, readPythonLogs, type PythonProject,
} from "@/app/projects/python/python-project-client"
import {
  readProjectLogCatalog as readExistingCatalog, readProjectLogLines as readExistingLines,
  redactProjectLog, type LogSourceStatus, type ProjectLogTarget as ExistingLogTarget,
} from "@/lib/hosting-observability-client"

export type { LogSourceStatus }
export type ProjectLogTarget = ExistingLogTarget | {
  kind: "python"; key: string; id: string; name: string; project: PythonProject
}
export type PythonLogAccess = { token: string; authenticated: boolean }

export async function readProjectLogCatalog(signal: AbortSignal | undefined, access: PythonLogAccess) {
  const timer = AbortSignal.timeout(10_000)
  const request = signal ? AbortSignal.any([signal, timer]) : timer
  const [existing, python] = await Promise.allSettled([
    readExistingCatalog(signal), readPythonCatalog(access.token, request),
  ])
  if (signal?.aborted) throw new Error("Request cancelled")
  const known = existing.status === "fulfilled" ? existing.value :
    { targets: [], staticStatus: "error" as const, nodeStatus: "error" as const }
  const pythonStatus: LogSourceStatus | "restricted" = python.status === "fulfilled"
    ? python.value.accessMode === "trusted-lan" || access.authenticated || access.token ? "ready" : "restricted"
    : python.reason instanceof PythonRequestError && python.reason.status === 404 ? "disabled"
      : python.reason instanceof PythonRequestError && [401, 403].includes(python.reason.status) ? "restricted" : "error"
  const pythonTargets: ProjectLogTarget[] = python.status === "fulfilled" && pythonStatus === "ready"
    ? python.value.projects.map(project => ({
        key: "python:" + project.id, id: project.id, name: project.name, kind: "python", project,
      }))
    : []
  return { ...known, targets: [...known.targets, ...pythonTargets], pythonStatus }
}

export async function readProjectLogLines(target: ProjectLogTarget, signal?: AbortSignal, pythonToken = "") {
  if (target.kind !== "python") return readExistingLines(target, signal)
  if (target.key !== "python:" + target.id || target.project.id !== target.id)
    throw new Error("Invalid owned Python project identity")
  const timeout = AbortSignal.timeout(10_000)
  const request = signal ? AbortSignal.any([signal, timeout]) : timeout
  return (await readPythonLogs(target.project, pythonToken, request)).slice(-50).map(redactProjectLog)
}
