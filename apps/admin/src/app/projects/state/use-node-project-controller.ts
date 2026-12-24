import { usePanelAuth } from "../../security/panel-auth-client"
import { getHostingOwnerToken, useHostingOwnerToken } from "../../security/hosting-session"
import { useHostingToast } from "../../use-hosting-toast"
import * as React from "react"
import { useNodeCreateRecovery } from "./use-node-create-recovery"
import { useSearchParams } from "react-router-dom"
import { nodeCatalogRevisionChanged, expectedNodeRelease, matchesNodeObservedRuntime, matchesNodeReadiness, matchesNodeRuntimeReply, nodeRuntimeUnconfirmedMessage, type NodeRuntimeAction } from "./node-runtime-receipts"
import { useNodeProjectInspection } from "../use-node-project-inspection"
import { useNodeProjectLogs } from "../use-node-project-logs"
import { useNodeHostDiagnostics } from "../use-node-host-diagnostics"
import type { NodeArtifactReview, NodeCompactCandidate } from "../node-artifact-client"
import { useNodeProjectScopedRead } from "../use-node-project-scoped-read"
import { api, disabledMessage, examplePackage, exampleLock, exampleSource, parseProjectCatalog, requestJson, NodePublicationBlocksRuntime,
  type Project, type RuntimeState, type RuntimePlan, type NodeHealth, type DependencyReview, type BuildReview, type RollbackPreflight } from "../node-project-client"
/** Shared owner session, selection, mutation serialization and verified inspection. */
export function useNodeProjectController(routeProject?: string | null) {
  const [searchParams, setSearchParams] = useSearchParams()
  const lanView = typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname)
  const token = useHostingOwnerToken()
  const panelSession = usePanelAuth()?.status.authenticated === true
  const [accessMode, setAccessMode] = React.useState<"protected" | "trusted-lan">("protected")
  const getJson = React.useCallback((url: string, method?: "POST", body?: unknown) =>
    requestJson(url, method, body, getHostingOwnerToken()), [])
  const requestedProject = routeProject === undefined ? searchParams.get("project") : routeProject
  const appliedDeepLink = React.useRef<string | null>(null)
  const initialInspectionSequence = React.useRef(0)
  const [inspectedProject, setInspectedProject] = React.useState<string | null>(null)
  const [projects, setProjects] = React.useState<Project[]>([])
  const catalogRequest = React.useRef(0)
  const verifiedCatalog = React.useRef<Project[]>([])
  React.useEffect(() => () => { catalogRequest.current += 1 }, [])
  const [catalogReading, setCatalogReading] = React.useState(true)
  const [catalogState, setCatalogState] = React.useState<"loading" | "ready" | "disabled" | "error">("loading")
  const knownRouteProject = catalogState === "ready" && requestedProject !== null &&
    /^node-[a-f0-9]{32}$/.test(requestedProject) && projects.some(project => project.id === requestedProject)
  // Lock the workspace from the first render, before inspection starts.
  const initialInspectionSettled = knownRouteProject && inspectedProject === requestedProject
  const initialInspectionPending = knownRouteProject && !initialInspectionSettled
  const ownerAuthorized = catalogState === "ready" && (accessMode === "trusted-lan" || panelSession || Boolean(token))
  const [selectedId, setSelectedId] = React.useState("")
  const selectedIdRef = React.useRef(selectedId)
  React.useEffect(() => { selectedIdRef.current = selectedId }, [selectedId])
  const { name, setName, createPhase, setCreatePhase, creatingRef, beginCreateIntent, finishCreateIntent, reconcileCreateIntent } =
    useNodeCreateRecovery(verifiedCatalog, projects, requestedProject, knownRouteProject, ownerAuthorized)
  const [manifest, setManifest] = React.useState(examplePackage)
  const [lockfile, setLockfile] = React.useState(exampleLock)
  const [source, setSource] = React.useState(exampleSource)
  const [sourceOrigin, setSourceOrigin] = React.useState<"example" | "github" | "local" | "staged" | "edited" | "unverified" | "artifact-review" | "artifact-staged">("example")
  const [extraFiles, setExtraFiles] = React.useState<Record<string, string>>({})
  const [assetFiles, setAssetFiles] = React.useState<Record<string, string>>({})
  const [githubRepository, setGithubRepository] = React.useState("")
  const [githubReview, setGithubReview] = React.useState<{
    repository: string; commit: string; changed: string[]
    dependencies: number; buildRequired: boolean; extraCount: number; assetCount: number
  } | null>(null)
  const [artifactReview, setArtifactReview] = React.useState<(NodeArtifactReview & { projectId: string; expectedCandidate: string | null; expectedRevision: number; expectedPreviousCandidate: string | null; expectedActiveRelease: string | null }) | null>(null)
  const [compactCandidate, setCompactCandidate] = React.useState<NodeCompactCandidate | null>(null)
  const [editorDirty, setEditorDirty] = React.useState(false)
  const [approved, setApproved] = React.useState(false)
  const [preview, setPreview] = React.useState<{ release: string; body: string } | null>(null)
  const [health, setHealth] = React.useState<NodeHealth | null>(null)
  const [dependencyReview, setDependencyReview] = React.useState<DependencyReview | null>(null)
  const [dependencyInstallEnabled, setDependencyInstallEnabled] = React.useState(false)
  const [dependencyApproved, setDependencyApproved] = React.useState(false)
  const [buildReview, setBuildReview] = React.useState<BuildReview | null>(null)
  const [buildEnabled, setBuildEnabled] = React.useState(false)
  const [buildApproved, setBuildApproved] = React.useState(false)
  const [rollbackPreflight, setRollbackPreflight] = React.useState<RollbackPreflight | null>(null)
  const [buildCheck, setBuildCheck] = React.useState<{
    release: string; status: "syntax-valid" | "syntax-invalid"; executed: false
  } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const actionInFlight = React.useRef(false)
  const [error, setError] = React.useState<string | null>(null)
  const setMessage = useHostingToast("info")
  const [feedbackScope, setFeedbackScope] = React.useState("project")
  const [runtimeRecoveryId, setRuntimeRecoveryId] = React.useState<string | null>(null)
  const [pendingView, setPendingView] = React.useState<{ project: Project; runtime: RuntimeState; plan: RuntimePlan | null; executionEnabled: boolean } | null>(null)
  const {
    nodeTools, registries, toolchainStatus, registryStatus, toolchainError, registryError,
    checkTools, inspectRegistries, resetDiagnostics,
  } = useNodeHostDiagnostics(getJson)
  const { invalidateRead, readScoped } = useNodeProjectScopedRead(getJson)
  const { logLines, logsLoading, logsError, logsChecked, resetLogs, loadLogs } = useNodeProjectLogs(getJson)
  const resetRuntimeReviews = React.useCallback(() => {
    setHealth(null)
    setDependencyReview(null)
    setDependencyApproved(false)
    setDependencyInstallEnabled(false)
    setBuildReview(null)
    setBuildApproved(false)
    setBuildEnabled(false)
    setRollbackPreflight(null)
  }, [])
  const {
    releases, releasesLoading, releasesChecked, releasesError,
    runtime, runtimePresentation, runtimeLoading, setRuntime, plan, setPlan,
    executionEnabled, setExecutionEnabled, loadReleases, loadRuntime, beginInspection,
  } = useNodeProjectInspection(getJson, resetRuntimeReviews)
  // A shared session lock discards project-local approvals; navigating to
  // Security does not create or keep a second per-runtime token session.
  const previousToken = React.useRef(token)
  React.useEffect(() => {
    const previous = previousToken.current
    previousToken.current = token
    if (!previous || previous === token) return
    let current = true
    void Promise.resolve().then(() => {
      if (!current) return
      setApproved(false)
      resetRuntimeReviews()
      setPlan(null)
      setExecutionEnabled(false)
    })
    return () => { current = false }
  }, [token, resetRuntimeReviews, setPlan, setExecutionEnabled])
  const selected = projects.find((project) => project.id === selectedId)
  const canPublish = Boolean(
    catalogState === "ready" && selected && !busy && ownerAuthorized && !editorDirty && (accessMode === "trusted-lan" || approved) && executionEnabled &&
    plan?.allowed && selected.candidateRelease &&
    plan.release === selected.candidateRelease &&
    runtime?.activeRelease !== selected.candidateRelease
  )
  const refresh = React.useCallback(async () => {
    const request = ++catalogRequest.current
    setCatalogReading(true)
    try {
      const data = await getJson(api)
      // Stale responses do not change the catalog or its dependent selection.
      if (request !== catalogRequest.current) return verifiedCatalog.current
      const catalog = parseProjectCatalog(data.projects)
      if (data.accessMode !== undefined && data.accessMode !== "protected" && data.accessMode !== "trusted-lan")
        throw new Error("Invalid Node access policy")
      setAccessMode(data.accessMode === "trusted-lan" ? "trusted-lan" : "protected")
      const selectedBefore = verifiedCatalog.current.find(project => project.id === selectedIdRef.current)
      const selectedAfter = catalog.find(project => project.id === selectedIdRef.current)
      // Reuse a selected project only while its verified release revision is unchanged.
      // Source staging in this panel re-reads runtime after this invalidation.
      if (selectedBefore && selectedAfter && nodeCatalogRevisionChanged(selectedBefore, selectedAfter)) {
        invalidateRead()
        beginInspection()
        resetLogs()
        setApproved(false)
        setPreview(null)
        setBuildCheck(null)
        setGithubReview(null)
        if (selectedBefore.candidateRelease !== selectedAfter.candidateRelease)
          setSourceOrigin(origin => origin === "staged" ? "unverified" : origin)
      }
      verifiedCatalog.current = catalog
      setProjects(catalog)
      setCatalogState("ready")
      setError(null)
      return catalog
    } catch (cause) {
      // Ignore late failures after a more recent refresh (or unmount).
      if (request !== catalogRequest.current) return verifiedCatalog.current
      verifiedCatalog.current = []
      appliedDeepLink.current = null; initialInspectionSequence.current += 1; setInspectedProject(null)
      setAccessMode("protected")
      invalidateRead()
      beginInspection()
      resetLogs()
      resetDiagnostics()
      setProjects([]); setSelectedId(""); setApproved(false)
      setPlan(null); setExecutionEnabled(false)
      if (cause instanceof Error && cause.message === disabledMessage) {
        setCatalogState("disabled")
        setError(null)
        return [] as Project[]
      }
      setCatalogState("error")
      throw cause
    } finally {
      if (request === catalogRequest.current) setCatalogReading(false)
    }
  }, [getJson, beginInspection, resetLogs, invalidateRead, resetDiagnostics, setPlan, setExecutionEnabled])
  React.useEffect(() => {
    let live = true
    void Promise.resolve().then(refresh).catch(cause => {
      if (live) setError(cause instanceof Error ? cause.message : "Could not load Node projects.")
    })
    return () => { live = false }
  }, [refresh])
  // A valid refreshed catalog may no longer contain the selected project.
  // Invalidate all project-scoped replies before an old runtime can reappear.
  React.useEffect(() => {
    if (catalogState !== "ready" || !selectedId ||
        projects.some(project => project.id === selectedId)) return
    let active = true
    void Promise.resolve().then(() => {
      if (!active) return
      invalidateRead()
      beginInspection()
      resetLogs()
      setSelectedId("")
      setApproved(false)
      setPreview(null)
      setBuildCheck(null)
      setGithubReview(null)
      setEditorDirty(false)
    })
    return () => { active = false }
  }, [catalogState, projects, selectedId, invalidateRead, beginInspection, resetLogs])
  const action = (fn: () => Promise<void>, scope = "project") => {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setPendingView(selected && runtime ? { project: selected, runtime, plan, executionEnabled } : null)
    setFeedbackScope(scope)
    setBusy(true); setError(null); setMessage(null)
    void fn().catch(cause => setError(cause instanceof Error ? cause.message : "Operation rejected"))
      .finally(() => {
        actionInFlight.current = false
        setPendingView(null)
        setBusy(false)
      })
  }
  React.useEffect(() => {
    let current = true
    // Route changes schedule inspection; only the latest committed effect may start it.
    void Promise.resolve().then(() => {
      if (!current) return
      if (requestedProject === null) {
        appliedDeepLink.current = null; setInspectedProject(null)
        return
      }
      if ((routeProject !== undefined && busy) || !knownRouteProject ||
          appliedDeepLink.current === requestedProject) return
      appliedDeepLink.current = requestedProject
      const inspection = ++initialInspectionSequence.current
      setInspectedProject(null)
      setFeedbackScope("project"); setMessage(null); setError(null)
      invalidateRead()
      beginInspection()
      resetLogs()
      setSelectedId(requestedProject); setApproved(false)
      setPreview(null)
      setManifest(examplePackage); setLockfile(exampleLock); setSource(exampleSource); setSourceOrigin("example")
      setExtraFiles({}); setAssetFiles({}); setBuildCheck(null); setEditorDirty(false)
      setGithubReview(null); setDependencyReview(null); setGithubRepository("")
      // Overview remains read-only while the route inspection settles.
      void Promise.allSettled([loadReleases(requestedProject), loadRuntime(requestedProject)])
        .then(results => {
          if (initialInspectionSequence.current !== inspection || appliedDeepLink.current !== requestedProject) return
          if (results.some(result => result.status === "rejected"))
            setError("Owning Node project unavailable. Refresh before any action.")
          setInspectedProject(requestedProject)
        })
    })
    return () => { current = false }
  }, [requestedProject, routeProject, busy, knownRouteProject, loadReleases, loadRuntime, beginInspection, resetLogs, invalidateRead, setMessage])
  const runRuntimeAction = async (id: string, operation: NodeRuntimeAction, body: unknown, successMessage: string) => {
    setRuntimeRecoveryId(null)
    const expectedState = operation === "stop" ? "stopped" : "running"
    const expectedRelease = expectedNodeRelease(operation, body, runtime)
    setApproved(false)
    setExecutionEnabled(false)
    // Existing readiness belongs to the previous runtime; the mutation may stop or replace it.
    setHealth(null)
    setRuntime(null)
    setPlan(null)
    let result: Record<string, unknown>
    try {
      result = await getJson(api + "/" + id + "/" + operation, "POST", body)
    } catch (cause) {
      setRuntimeRecoveryId(id)
      throw cause instanceof NodePublicationBlocksRuntime ? cause : new Error(nodeRuntimeUnconfirmedMessage(operation, "result"))
    }
    if (!matchesNodeRuntimeReply(result.runtime, expectedState, expectedRelease)) {
      setRuntimeRecoveryId(id)
      throw new Error(nodeRuntimeUnconfirmedMessage(operation, "response"))
    }
    try {
      const observed = await loadRuntime(id)
      if (!observed) return
      if (!matchesNodeObservedRuntime(observed, expectedState, expectedRelease)) {
        setExecutionEnabled(false)
        setRuntime(null)
        setPlan(null)
        setRuntimeRecoveryId(id)
        setError("Node action acknowledged, but runtime state differs. Review plan before retrying.")
        return
      }
      if (expectedState === "running") {
        const report = await getJson(api + "/" + id + "/health")
        if (!matchesNodeReadiness(report.health, expectedRelease)) {
          setExecutionEnabled(false)
          setRuntime(null)
          setPlan(null)
          setRuntimeRecoveryId(id)
          setError("Node process acknowledged, but HTTP readiness was not verified. Review plan before retrying.")
          return
        }
        setHealth({ state: "running", release: expectedRelease ?? null, ready: true })
      }
      setMessage(successMessage, "success")
    } catch {
      setExecutionEnabled(false)
      setRuntime(null)
      setPlan(null)
      setRuntimeRecoveryId(id)
      setError("Node action acknowledged, but runtime refresh failed. Review plan before retrying.")
    }
  }
  const selectProject = (project: Pick<Project, "id" | "name">) => action(async () => {
            setSearchParams(current => {
              const next = new URLSearchParams(current)
              next.delete("project")
              return next
            }, { replace: true })
            invalidateRead()
            beginInspection()
            resetLogs()
            setSelectedId(project.id); setApproved(false)
            setPreview(null)
            setManifest(examplePackage); setLockfile(exampleLock); setSource(exampleSource); setSourceOrigin("example")
            setExtraFiles({}); setAssetFiles({})
            setBuildCheck(null); setEditorDirty(false); setGithubReview(null)
            setDependencyReview(null)
            setGithubRepository("")
            await Promise.all([loadReleases(project.id), loadRuntime(project.id)])
  })
  return {
    token, accessMode, ownerAuthorized,
    getJson, projects, setProjects, verifiedCatalog,
    catalogState, catalogReading, initialInspectionPending,
    initialInspectionSettled,
    setCatalogState, selectedId, setSelectedId, name, setName,
    createPhase, setCreatePhase, creatingRef, beginCreateIntent, finishCreateIntent, reconcileCreateIntent, manifest, setManifest, lockfile,
    setLockfile, source, setSource, sourceOrigin, setSourceOrigin, extraFiles,
    setExtraFiles, assetFiles, setAssetFiles, githubRepository, setGithubRepository, githubReview,
    setGithubReview, artifactReview, setArtifactReview, compactCandidate, setCompactCandidate, editorDirty, setEditorDirty, approved, setApproved, preview,
    setPreview, health, setHealth, dependencyReview, setDependencyReview, dependencyInstallEnabled,
    setDependencyInstallEnabled, dependencyApproved, setDependencyApproved, buildReview, setBuildReview, buildEnabled,
    setBuildEnabled, buildApproved, setBuildApproved, rollbackPreflight, setRollbackPreflight, buildCheck,
    setBuildCheck, busy, actionInFlight, error, setError, pendingView, feedbackScope, setFeedbackScope, runtimeRecoveryId,
    setMessage, nodeTools, registries, toolchainStatus, registryStatus, toolchainError,
    registryError, checkTools, inspectRegistries, invalidateRead, readScoped, logLines,
    logsLoading, logsError, logsChecked, resetLogs, loadLogs, resetRuntimeReviews,
    releases, releasesLoading, releasesChecked, releasesError, runtime, runtimePresentation, runtimeLoading, setRuntime,
    plan, setPlan, executionEnabled, setExecutionEnabled, loadReleases, loadRuntime,
    beginInspection, selected, canPublish, refresh, action,
    runRuntimeAction, setSearchParams, lanView, selectProject,
  }
}
export type NodeProjectController = ReturnType<typeof useNodeProjectController>
export type SelectedNodeController = NodeProjectController & { selected: Project }
