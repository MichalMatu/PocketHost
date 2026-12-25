import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ProjectBack, WorkspaceCard } from "@/components/project-workspace"
import { useActionConfirmation } from "@/components/action-confirmation"
import { OperationRecovery } from "@/app/hosting/operation-recovery"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { reviewGithubSource, reviewGithubArtifact, confirmReviewedArtifact, stageCandidateSource, loadCandidateSource } from "../actions/node-source-actions"
import { prepareDependencies, prepareBuild } from "../actions/node-build-actions"
import { api, parseProjectCatalog } from "../node-project-client"
import { NodeSourceView } from "./node-source-view"
import { NodeBuildView } from "./node-build-view"
import { NodeFeedback } from "./node-feedback"
import { NodeProjectLogFeedback } from "../node-project-log-feedback"
import { useNodeReadiness } from "../use-node-readiness"
import { readinessCompatibilityMarker, suggestNodeReadinessSource } from "../node-readiness-compatibility"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeInitialSetupView({ controller: c, selection, onCheck, onExit, onOpen, refreshVersion }: {
  controller: SelectedNodeController; selection?: GitHubNodeSelection
  onCheck: () => void; onExit: () => void; onOpen: () => void; refreshVersion: number
}) {
  const { selected, runtime, health, plan, busy, ownerAuthorized, editorDirty, sourceOrigin, githubReview, lockfile } = c
  const release = selected.candidateRelease
  const disabled = busy || !ownerAuthorized
  const direct = c.accessMode === "trusted-lan"
  const readiness = useNodeReadiness(c)
  const [loadedPinned, setLoadedPinned] = useState(false)
  const [stageAwaitingReview, setStageAwaitingReview] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [showLogs, setShowLogs] = useState(false)
  const [startingRelease, setStartingRelease] = useState<string | null>(null)
  const inspectedFailure = useRef<string | null>(null)
  const confirmation = useActionConfirmation(
    JSON.stringify([selected.id, release, selected.deploymentCount, selection, c.sourceOrigin, c.editorDirty]), !disabled)
  const back = <ProjectBack label="Exit setup" disabled={busy} onBack={onExit} />
  const compact = c.compactCandidate
  const verifiedCompact = sourceOrigin === "artifact-staged" && compact !== null && compact.release === release && compact.revision === selected.deploymentCount
  const artifactDraft = sourceOrigin === "artifact-review" && c.artifactReview?.projectId === selected.id
  const verifiedSource = Boolean(release && !editorDirty && (sourceOrigin === "staged" || verifiedCompact))
  const reviewedPinned = Boolean(selection && githubReview?.repository === selection.repository &&
    githubReview.commit === selection.commit && sourceOrigin === "github")
  const draftLoaded = editorDirty && (artifactDraft || sourceOrigin === "local" || reviewedPinned || ((loadedPinned || advanced) && (sourceOrigin === "github" || sourceOrigin === "edited")))
  const sourceTexts = [c.source, ...Object.values(c.extraFiles)]
  const sourceObserved = (draftLoaded && !artifactDraft) || (verifiedSource && !verifiedCompact)
  const recovering = c.runtimeRecoveryId === selected.id && !runtime
  const mayLackReadiness = sourceObserved && !sourceTexts.some(source => source.includes("/__pockethost/ready"))
  // Literal references only; no claims about dynamic or generated assets.
  const sourceNames = new Set(["server.mjs", "package.json", "package-lock.json", ...Object.keys(c.extraFiles), ...Object.keys(c.assetFiles)])
  const references = new Set<string>()
  if (sourceObserved) {
    for (const match of c.source.matchAll(/new\s+URL\s*\(\s*['"]\.\/([A-Za-z0-9._/-]+)['"]\s*,\s*import\.meta\.url/g)) {
      if (!match[1].split("/").some(part => part === ".." || part === "." || !part)) references.add(match[1])
    }
    for (const match of (c.extraFiles["index.html"] ?? "").matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*['"](?:\.\/|\/)?([A-Za-z0-9._/-]+\.(?:js|css))['"]/gi)) {
      if (!match[1].split("/").some(part => part === ".." || part === "." || !part)) references.add(match[1])
    }
  }
  const missingFiles = [...references].filter(file => !sourceNames.has(file)).sort()
  // Do not block on optional URLs or assets that a declared build may generate.
  let hasBuild = true
  try { hasBuild = Boolean(JSON.parse(c.manifest).scripts?.build) } catch { /* Leave validation to the host. */ }
  const startupReads = [...c.source.matchAll(/^(?:const|let|var)\s+[^=\n]+=[^\n]*await\s+(?:[A-Za-z_$][\w$]*\.)?readFile\s*\(\s*new\s+URL\s*\(\s*['"]\.\/([A-Za-z0-9._/-]+)['"]\s*,\s*import\.meta\.url/gm)]
  const requiredMissing = !hasBuild && startupReads.some(match => missingFiles.includes(match[1]))
  const suggestedReadiness = mayLackReadiness ? suggestNodeReadinessSource(c.source) : null
  const applyReadiness = () => {
    if (!suggestedReadiness || disabled || recovering || runtime?.activeRelease) return
    c.setSource(suggestedReadiness)
    c.setSourceOrigin("edited")
    c.setEditorDirty(true)
    c.setApproved(false)
    c.setGithubReview(null)
    c.setDependencyReview(null)
    c.setBuildCheck(null)
    c.setPlan(null)
    c.setExecutionEnabled(false)
    c.setMessage("Readiness support added to the local draft. Review and validate before starting.", "success")
    setLoadedPinned(true)
    setStartingRelease(null)
    setAdvanced(false)
  }
  const adaptationAction = <Button disabled={disabled || recovering || Boolean(runtime?.activeRelease)}
    onClick={applyReadiness}>Add readiness support</Button>
  const sourceIssues = <>
    {missingFiles.length > 0 && <p role="status" className="text-sm break-words text-destructive">
      Referenced files missing from imported source: {missingFiles.join(", ")}.
    </p>}
    {mayLackReadiness && <p className="text-sm text-muted-foreground">{suggestedReadiness
      ? "This standard Node HTTP server needs PocketHost readiness support. Add it to the local draft; GitHub stays unchanged."
      : "The PocketHost readiness route was not found. Review source before starting."}</p>}
    {sourceObserved && c.source.includes(readinessCompatibilityMarker) &&
      <p className="text-sm text-muted-foreground">Local readiness support is included in server.mjs. The original GitHub repository is unchanged.</p>}
  </>
  const loadPinned = async (larger = false) => {
    if (!selection || disabled) return
    if (editorDirty && !await confirmation.confirm({
      title: "Replace unsaved source", description: "Load the selected GitHub revision? No staged or running release will change.", confirmLabel: "Load revision",
    })) return
    c.action(async () => {
      if (larger) await reviewGithubArtifact(c, selection)
      else await reviewGithubSource(c, selection)
      setLoadedPinned(true)
      setAdvanced(false)
    })
  }
  const checkStagedSource = () => c.action(async () => {
    if (!selection) throw new Error("Open source details to verify this draft.")
    if (sourceOrigin === "artifact-review") {
      const review = c.artifactReview
      if (!review || "frame" in review || review.repository !== selection.repository || review.commit !== selection.commit || review.directory !== selection.directory)
        throw new Error("The selected source changed. Review it before staging.")
      await confirmReviewedArtifact(c)
      setLoadedPinned(true)
      setStageAwaitingReview(false)
      return
    }
    const snapshot = parseProjectCatalog((await c.getJson(api)).projects)
    const observed = snapshot.find(project => project.id === selected.id)
    const refreshed = (await c.refresh()).find(project => project.id === selected.id)
    if (!observed || !refreshed || observed.candidateRelease !== refreshed.candidateRelease ||
        observed.deploymentCount !== refreshed.deploymentCount || observed.state !== refreshed.state)
      throw new Error("The draft is not confirmed. Check it again before staging.")
    await c.loadRuntime(selected.id)
    if (sourceOrigin === "artifact-staged") await loadCandidateSource({ ...c, selected: refreshed })
    else await reviewGithubSource({ ...c, selected: refreshed }, selection)
    setLoadedPinned(true)
    setStageAwaitingReview(false)
  })
  const failedLaunch = Boolean(release && runtime && !runtime.activeRelease &&
    [...runtime.history].reverse().find(event => event.release === release)?.action === "failed")
  const launchRecovery = Boolean(!runtime?.activeRelease && release &&
    (startingRelease === release || recovering || failedLaunch))
  useEffect(() => {
    if (!release || disabled || recovering || !runtime || runtime.state === "unknown" || runtime.activeRelease ||
        editorDirty || sourceObserved || inspectedFailure.current === release) return
    inspectedFailure.current = release
    c.action(async () => { await loadCandidateSource(c); c.setMessage(null) })
  }, [release, disabled, recovering, runtime, editorDirty, sourceObserved, c])
  const running = Boolean(runtime?.activeRelease && runtime.state === "running")
  const verifiedRunning = Boolean(running && runtime?.activeRelease === release && health?.ready === true &&
    health.state === "running" && health.release === release)
  const localAddress = verifiedRunning && direct && runtime?.lanPort
    ? "http://" + window.location.hostname + ":" + runtime.lanPort + "/" : null
  const planReady = Boolean(plan?.allowed && plan.release === release && c.executionEnabled &&
    runtime && runtime.state !== "unknown" && !runtime.activeRelease && !recovering)
  const blockedDetails = plan ? [...plan.missingTools, ...plan.conflicts, ...(plan.dependencyIssues ?? [])] : []
  const logs = <>{showLogs && <NodeProjectLogFeedback lines={c.logLines} loading={c.logsLoading} error={c.logsError} checked={c.logsChecked} />}</>
  const logAction = <Button variant="outline" disabled={disabled} onClick={() => {
    setShowLogs(true)
    c.action(async () => { await c.loadLogs(selected.id) })
  }}>View startup logs</Button>
  const feedback = <NodeFeedback controller={c} showDiagnostics={false} />

  // Never run an update from first-launch setup. A pre-existing active release is management work.
  if (runtime?.activeRelease) return <WorkspaceCard title={verifiedRunning ? "Application ready" : running ? "Check application" : "Application already deployed"}
    description={verifiedRunning ? "Step 4 of 4 · Running and HTTP ready" : "An owned release already exists."}>
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{selected.name}</h3>
      <Badge variant={verifiedRunning ? "secondary" : "outline"}>{verifiedRunning ? "Running" : runtime.state}</Badge></div>
    <div className="flex flex-col items-start gap-3">
      {localAddress && <a className="break-all underline underline-offset-2" href={localAddress}
        target="_blank" rel="noopener noreferrer" aria-label={"Open application at " + new URL(localAddress).host}>
        {new URL(localAddress).host}
      </a>}
      {running && !verifiedRunning && <p className="text-sm text-muted-foreground">Verify HTTP before treating this application as ready.</p>}
      {feedback}
      <div className="flex flex-wrap gap-2">
        {running && !verifiedRunning && <Button disabled={disabled || readiness.checking} onClick={readiness.verify}>Verify HTTP</Button>}
        <Button variant={verifiedRunning ? "default" : "outline"} disabled={busy} onClick={onOpen}>Manage application</Button>
      </div>
    </div>
  </WorkspaceCard>

  if (launchRecovery && !editorDirty) return <>
    <WorkspaceCard title={busy && startingRelease === release ? "Starting application" : failedLaunch ? "Application did not start" : "Check startup result"}
      description="Step 4 of 4 · Start on this device" action={back}>
      <p className="font-medium">{selected.name}</p>
      {busy && startingRelease === release ? <p role="status" className="text-sm">Waiting for the host to confirm startup…</p> :
        failedLaunch ? <p className="text-sm text-destructive">The host recorded a failed launch. There is no active release.</p> :
        <p className="text-sm text-muted-foreground">Startup is not confirmed. Check the current application before retrying.</p>}
      {sourceIssues}
      {requiredMissing && <p className="text-sm text-destructive">Startup requires a file that was not imported. Correct the source before retrying.</p>}
      {feedback}
      {!direct && !recovering && failedLaunch && !requiredMissing && (sourceObserved || verifiedCompact) && planReady &&
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="size-4 shrink-0"
          checked={c.approved} disabled={disabled} onChange={event => c.setApproved(event.target.checked)} />
          I approve running this trusted application.
        </label>}
      <div className="flex flex-wrap gap-2">
        {recovering && <Button disabled={busy} onClick={onCheck}>Check application</Button>}
        {!recovering && failedLaunch && suggestedReadiness && verifiedSource && adaptationAction}
        {logAction}
        <Button variant="outline" disabled={busy || !verifiedSource} onClick={() => setAdvanced(value => !value)}>
          {advanced ? "Hide source details" : "Review source"}
        </Button>
        {!recovering && failedLaunch && !requiredMissing && !suggestedReadiness && (sourceObserved || verifiedCompact) && planReady && <Button
          disabled={!c.canPublish || disabled} onClick={() => c.action(() => c.runRuntimeAction(selected.id, "deploy",
            { approved: true, release }, "Application started and HTTP readiness verified."))}>Retry start</Button>}
      </div>
      {logs}
    </WorkspaceCard>
    {advanced && verifiedSource && <NodeSourceView controller={c} standalone guidedDetails githubSelection={selection} />}
  </>

  if (!verifiedSource) return <>
    <WorkspaceCard title="Prepare source" description="Step 3 of 4 · Review and prepare the selected revision" action={back}>
      <p className="font-medium break-all">{selected.name}{selection ? " · " + selection.repository : ""}</p>
      {selection && <p className="text-sm text-muted-foreground">Revision {selection.commit.slice(0, 12)} · {selection.directory || "/"}</p>}
      {selection ? <>
        {!draftLoaded && <p className="text-sm text-muted-foreground">Load the selected repository. This reads its files only; nothing runs.</p>}
        {draftLoaded && <p className="text-sm">{artifactDraft ? c.artifactReview!.files.length + " files reviewed. Validate and stage the selected inventory." : lockfile.trim() ? "Source loaded. Validate and save the draft to continue." : "Source loaded. Resolve the npm lock before staging."}</p>}
        {sourceIssues}
        {feedback}
        {recovering && <OperationRecovery onCheck={onCheck} />}
        <div className="flex flex-wrap gap-2">
          {!draftLoaded && <Button disabled={disabled || recovering} onClick={() => void loadPinned()}>
            {release ? "Verify selected repository" : "Load selected repository"}
          </Button>}
          {!draftLoaded && c.error && !selection.draftWithoutLock && !selection.artifactOnly && <Button variant="outline" disabled={disabled || recovering} onClick={() => void loadPinned(true)}>Review larger source</Button>}
          {stageAwaitingReview && !busy && <Button disabled={disabled} onClick={checkStagedSource}>Check staged source</Button>}
          {draftLoaded && suggestedReadiness && !stageAwaitingReview && adaptationAction}
          {draftLoaded && (artifactDraft || lockfile.trim()) && !stageAwaitingReview && !suggestedReadiness && <Button disabled={disabled || recovering}
            onClick={() => c.action(async () => {
              setStageAwaitingReview(true)
              await stageCandidateSource(c)
              c.setMessage("Source validated and saved.", "success")
              setStageAwaitingReview(false)
            })}>Validate and continue</Button>}
          {draftLoaded && <Button variant="outline" disabled={busy} onClick={() => setAdvanced(value => !value)}>
            {advanced ? "Hide source details" : "Source details"}
          </Button>}
        </div>
      </> : <>
        <p className="text-sm text-muted-foreground">Load the saved candidate, or choose source for this private draft.</p>
        {release && <Button disabled={disabled} onClick={() => c.action(() => loadCandidateSource(c))}>Verify staged source</Button>}
        {feedback}
      </>}
      {confirmation.dialog}
    </WorkspaceCard>
    {(!selection || advanced) && <NodeSourceView controller={c} standalone guidedDetails={Boolean(selection)} githubSelection={selection} />}
    {draftLoaded && !artifactDraft && !lockfile.trim() && <NodeBuildView controller={c} standalone refreshVersion={refreshVersion} />}
  </>

  if (!planReady) return <>
    <WorkspaceCard title="Prepare application" description="Step 3 of 4 · Dependencies and build" action={back}>
      <p className="font-medium">{selected.name}</p>
      <p className="text-sm text-muted-foreground">{recovering ? "The last runtime action is unconfirmed. Check its state before retrying." :
        plan ? plan.reason : "Review the host preparation plan before starting."}</p>
      {blockedDetails.length > 0 && <p role="status" className="text-sm break-words">{blockedDetails.join(", ")}</p>}
      {feedback}
      {recovering ? <OperationRecovery onCheck={onCheck} /> : <div className="flex flex-wrap gap-2">
        {direct && <Button disabled={disabled || Boolean(c.error) || !runtime || runtime.state === "unknown"} onClick={() => c.action(async () => {
          await prepareDependencies(c)
          await prepareBuild(c)
          await c.loadRuntime(selected.id)
        })}>Prepare dependencies and build</Button>}
        <Button variant="outline" disabled={busy} onClick={onCheck}>Check preparation</Button>
      </div>}
      {c.error && logAction}
      {logs}
    </WorkspaceCard>
    {!direct && !recovering && <NodeBuildView controller={c} standalone refreshVersion={refreshVersion} />}
  </>

  return <WorkspaceCard title="Start application" description="Step 4 of 4 · Start on this device" action={back}>
    <p className="font-medium">{selected.name}</p>
    <p className="text-sm text-muted-foreground">The source is staged and the host has approved the preparation plan. Starting runs this application as the Termux user. Public access is a separate action.</p>
    {!direct && <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0" checked={c.approved} disabled={disabled}
        onChange={event => c.setApproved(event.target.checked)} />
      I approve running this trusted application.
    </label>}
    {sourceIssues}
    {requiredMissing && <p className="text-sm text-destructive">Startup requires a file that was not imported. Correct the source before starting.</p>}
    {feedback}
    <div className="flex flex-wrap gap-2">
      {suggestedReadiness && adaptationAction}
      {!suggestedReadiness && <Button disabled={!c.canPublish || recovering || disabled || requiredMissing} onClick={() => {
        setStartingRelease(release)
        c.action(() => c.runRuntimeAction(selected.id, "deploy",
          { approved: true, release }, "Application started and HTTP readiness verified."))
      }}>Start application</Button>}
      {(missingFiles.length > 0 || mayLackReadiness) && <Button variant="outline" disabled={busy} onClick={() => setAdvanced(value => !value)}>
        {advanced ? "Hide source details" : "Review source"}
      </Button>}
      {c.error && <>{logAction}<Button variant="outline" disabled={busy} onClick={onCheck}>Check runtime</Button></>}
    </div>
    {logs}
    {advanced && <NodeSourceView controller={c} standalone guidedDetails githubSelection={selection} />}
  </WorkspaceCard>
}
