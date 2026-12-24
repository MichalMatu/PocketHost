import { useEffect, useRef, useState } from "react"
import { HostingLoading } from "@/components/hosting-loading"
import { WorkspaceCard } from "@/components/project-workspace"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { NodeFeedback } from "./node-feedback"
import { NodeRuntimeConfigView } from "./node-runtime-config-view"
import { CodeTextarea } from "@/components/project-code-textarea"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Input } from "@/components/ui/input"
import { jsonApiStarter } from "../node-starters"
import { readLocalNodeFiles, readLocalNodeFolder, readLocalNodeArtifactFolder, needsLocalNodeArtifact, type LocalNodeFolder, type LocalNodeArtifact } from "@/lib/node-source-import"
import { readLocalNodeZip, readLocalNodeArtifactZip } from "../node-source-zip"
import { reviewGithubSource, reviewGithubArtifact, reviewLocalArtifact, confirmReviewedArtifact, loadCandidateSource, readCandidateSource, stageCandidateSource, restoreCandidateSource } from "../actions/node-source-actions"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeSourceView({ controller, standalone = false, githubSelection, guidedDetails = false }: { controller: SelectedNodeController; standalone?: boolean; githubSelection?: GitHubNodeSelection; guidedDetails?: boolean }) {
  const { sourceOrigin, busy, ownerAuthorized, setManifest, setLockfile, setSource, setSourceOrigin, setExtraFiles, setAssetFiles, setEditorDirty, resetRuntimeReviews, setApproved, setBuildCheck, setPlan, setPreview, setExecutionEnabled, setGithubReview, setError, setMessage, githubRepository, setGithubRepository, action, selected, githubReview, setDependencyReview, setBuildReview, manifest, lockfile, source, extraFiles, assetFiles, editorDirty } = controller
  // Only an untouched example in the trusted-LAN workspace is eligible.
  // Never replace a dirty draft, a selected GitHub import or a loaded editor.
  const autoRelease = standalone && controller.accessMode === "trusted-lan" && ownerAuthorized &&
    !editorDirty && (sourceOrigin === "unverified" || (sourceOrigin === "example" && !githubSelection)) ? selected.candidateRelease : null
  const { getJson } = controller
  const autoKey = autoRelease ? JSON.stringify([selected.id, autoRelease, selected.deploymentCount]) : null
  const [failedSource, setFailedSource] = useState<string | null>(null)
  const loadButton = useRef<HTMLButtonElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const keyboardLoad = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (busy || !keyboardLoad.current) return
    const trigger = keyboardLoad.current
    keyboardLoad.current = null
    const document = trigger.ownerDocument
    // A native disabled control may lose focus while a read is pending.
    // Respect a new focus target and only repair focus within this Source view.
    if (document.activeElement === document.body || document.activeElement === trigger)
      (loadButton.current ?? editButton.current)?.focus({ preventScroll: true })
  }, [busy, sourceOrigin])
  const [method, setMethod] = useState(githubSelection ? "github" : "")
  const [manualGitHub, setManualGitHub] = useState<string | null>(null)
  const initialPinnedKey = standalone && githubSelection && !selected.candidateRelease
    ? JSON.stringify([selected.id, githubSelection.repository, githubSelection.commit, githubSelection.directory]) : null
  const alternateOpen = initialPinnedKey !== null && manualGitHub === initialPinnedKey
  const shows = (value: string) => !guidedDetails && (!standalone || method === value)
  const sourcePending = autoKey !== null && failedSource !== autoKey
  useEffect(() => {
    if (!autoRelease || !sourcePending || busy) return
    let current = true
    void readCandidateSource(getJson, selected.id, autoRelease, selected.deploymentCount).then(value => {
      if (!current) return
      if (value.kind === "artifact") {
        controller.setCompactCandidate(value); controller.setArtifactReview(null)
        setManifest(""); setLockfile(""); setSource(""); setExtraFiles({}); setAssetFiles({})
        setSourceOrigin("artifact-staged")
      } else {
        controller.setCompactCandidate(null); controller.setArtifactReview(null)
        setManifest(value.manifest); setLockfile(value.lockfile); setSource(value.source)
        setExtraFiles(value.extraFiles); setAssetFiles(value.assetFiles)
        setSourceOrigin("staged")
      }
    }).catch(() => { if (current) setFailedSource(autoKey) })
    return () => { current = false }
  }, [autoRelease, autoKey, sourcePending, busy, getJson, selected.id, setManifest,
    setLockfile, setSource, setExtraFiles, setAssetFiles, setSourceOrigin, selected.deploymentCount, controller.setCompactCandidate, controller.setArtifactReview])
  const confirmation = useActionConfirmation(
    JSON.stringify([selected.id, selected.name, selected.candidateRelease, selected.deploymentCount, sourceOrigin, manifest, lockfile, source, editorDirty, Object.keys(extraFiles), Object.keys(assetFiles)]),
    !busy && ownerAuthorized,
  )
  const origin = sourceOrigin === "example" ? (autoKey && failedSource === autoKey
    ? "Example — staged source could not be loaded" : "Example — not deployed") :
    sourceOrigin === "unverified" ? "Staged source not verified — load the current candidate" :
    sourceOrigin === "staged" ? "Staged candidate — not necessarily live" :
    sourceOrigin === "artifact-staged" ? "Verified staged file inventory" : sourceOrigin === "artifact-review" ? (controller.artifactReview && "frame" in controller.artifactReview ? "Local file inventory — not staged" : "GitHub file inventory — not staged") :
    sourceOrigin === "github" ? "GitHub — not staged" :
    sourceOrigin === "local" ? "Local — not staged" : "Draft — not staged"
  const artifactDraft = sourceOrigin === "artifact-review" && controller.artifactReview?.projectId === selected.id
  const artifactStaged = sourceOrigin === "artifact-staged" && controller.compactCandidate !== null && controller.compactCandidate.release === selected.candidateRelease && controller.compactCandidate.revision === selected.deploymentCount
  const sourceUnavailable = sourceOrigin === "unverified" || sourceOrigin === "artifact-review" || sourceOrigin === "artifact-staged"
  const extraNames = Object.keys(extraFiles).sort()
  const assetNames = Object.keys(assetFiles).sort()
  const replaceDraft = (description: string) => !standalone || !editorDirty ? Promise.resolve(true) : confirmation.confirm({
    title: "Replace source draft", description, confirmLabel: "Replace draft",
  })
  const localAttempt = artifactDraft && controller.artifactReview && "frame" in controller.artifactReview && controller.artifactReview.attempted
  const loadLocalBundle = async (load: () => Promise<LocalNodeFolder>, loadArtifact: () => Promise<LocalNodeArtifact>, label: string) => {
    if (!await replaceDraft("Replace the unsaved draft with " + label.toLowerCase() + "? No staged or running release will change.")) return
    action(async () => {
    let local: LocalNodeFolder
    try { local = await load() }
    catch (error) {
      if (!needsLocalNodeArtifact(error)) throw error
      const reviewed = await loadArtifact()
      reviewLocalArtifact(controller, reviewed)
      return
    }
    controller.setArtifactReview(null); controller.setCompactCandidate(null)
    setManifest(local.manifest); setLockfile(local.lockfile); setSource(local.source)
    setSourceOrigin("local"); setExtraFiles(local.extraFiles); setAssetFiles(local.assetFiles)
    resetRuntimeReviews(); setApproved(false); setBuildCheck(null)
    setPlan(null); setPreview(null); setExecutionEnabled(false); setEditorDirty(true)
    setGithubReview(null)
    setMessage(label + " reviewed. Validate and stage to save its files; no code executed.")
    })
  }
  const editors = sourceOrigin === "artifact-review" || sourceOrigin === "artifact-staged" ? null : <>
    <label className="grid gap-1 text-sm">package.json
      <CodeTextarea aria-label="package.json" rows={8}
        value={manifest} onChange={event => { setManifest(event.target.value); setEditorDirty(true); setSourceOrigin("edited"); setApproved(false); setGithubReview(null); setDependencyReview(null) }} /></label>
    <label className="grid gap-1 text-sm">package-lock.json
      <CodeTextarea aria-label="package-lock.json" rows={8}
        value={lockfile} onChange={event => { setLockfile(event.target.value); setEditorDirty(true); setSourceOrigin("edited"); setApproved(false); setGithubReview(null); setDependencyReview(null) }} /></label>
    <label className="grid gap-1 text-sm">server.mjs
      <CodeTextarea aria-label="server.mjs" rows={8}
        value={source} onChange={event => { setSource(event.target.value); setEditorDirty(true); setSourceOrigin("edited"); setApproved(false); setGithubReview(null); setDependencyReview(null) }} /></label>
  </>
  const content = <>
    {!standalone && <details data-testid="node-source-safety" className="rounded-md border px-3 py-2 text-xs">
      <summary className="cursor-pointer font-medium">Deployment requirements</summary>
      <p className="mt-2 text-muted-foreground">
        {controller.accessMode === "trusted-lan" ? <>
          The application runs as the Termux user. Use the application link when running;
          public access is a separate action. Dependencies and build artifacts are verified before deployment.
        </> : <>
          The reviewed server.mjs runs as the Termux user after explicit approval.
          Dependency installation and builds require separate review and SHA-256 verification.
        </>}
        {" "}Generated dist files are not served unless server.mjs serves them.
        /__pockethost/ready must return the private X-PocketHost-Ready nonce.
        No automatic startup or publication.
      </p>
    </details>}
    {standalone && !guidedDetails && <div className="space-y-1">
      <label htmlFor="node-source-method" className="text-sm font-medium">Source</label>
      <select id="node-source-method" className="w-full rounded-md border bg-background p-2 text-sm"
        disabled={busy || !ownerAuthorized} value={method} onChange={event => setMethod(event.currentTarget.value)}>
        <option value="">Select import method</option>
        <option value="github">GitHub repository</option>
        <option value="zip">Import ZIP</option>
        <option value="folder">Import folder</option>
        <option value="files">Import local files</option>
        <option value="starter">Starter template</option>
      </select>
    </div>}
    {shows("starter") && <Button variant="outline" disabled={busy || !ownerAuthorized}
      onClick={async () => {
        if (!await confirmation.confirm({
          title: "Load JSON API starter",
          description: "Replace the editor draft of " + selected.name + " with the JSON API starter? Nothing is staged or started.",
          confirmLabel: "Replace draft",
        })) return
        controller.setArtifactReview(null); controller.setCompactCandidate(null)
        setManifest(jsonApiStarter.manifest); setLockfile(jsonApiStarter.lockfile)
        setSource(jsonApiStarter.source); setSourceOrigin("example")
        setExtraFiles({}); setAssetFiles({}); setEditorDirty(true)
        resetRuntimeReviews(); setApproved(false); setBuildCheck(null)
        setPlan(null); setPreview(null); setExecutionEnabled(false); setGithubReview(null)
        setError(null); setMessage("JSON API starter loaded. Review and stage when ready.")
      }}>Load JSON API starter</Button>}
    {shows("github") && (!initialPinnedKey || alternateOpen) && <div className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 flex-1 gap-1 text-sm">Public GitHub repository
        <Input aria-label="Public GitHub repository" placeholder="owner/repository"
          value={githubRepository} maxLength={150}
          onChange={event => {
            setGithubRepository(event.target.value)
            setGithubReview(null)
          }} />
      </label>
      <Button variant="outline" disabled={busy || !ownerAuthorized || !githubRepository.trim()}
        onClick={async () => {
          if (!await replaceDraft("Checking GitHub may replace the unsaved draft if source changes are found. Continue?")) return
          action(() => reviewGithubSource(controller))
        }}>{selected.candidateRelease ? "Check GitHub updates" : "Load GitHub source"}</Button>
    </div>}
    {shows("github") && githubSelection && <div className="space-y-2">
      <p className="text-sm break-all">Selected GitHub source: {githubSelection.repository} · {githubSelection.directory || "/"} · {githubSelection.commit.slice(0, 12)}</p>
      {initialPinnedKey && <p className="text-sm text-muted-foreground">Load this revision to review it. Staging source does not install dependencies, build, start the application or make it public.</p>}
      <Button variant="outline" disabled={busy || !ownerAuthorized} onClick={async () => {
        if (!await replaceDraft("Load the selected GitHub source in place of the unsaved draft?")) return
        action(() => reviewGithubSource(controller, githubSelection))
      }}>{githubSelection.draftWithoutLock ? "Load selected npm draft" : "Load selected GitHub source"}</Button>
      {initialPinnedKey && <Button variant="ghost" disabled={busy || !ownerAuthorized} aria-expanded={alternateOpen}
        onClick={() => setManualGitHub(alternateOpen ? null : initialPinnedKey)}>
        {alternateOpen ? "Hide alternative repository" : "Use a different public repository"}
      </Button>}
    </div>}
    {shows("github") && githubSelection && controller.error && !githubSelection.draftWithoutLock && !githubSelection.artifactOnly && !artifactDraft &&
      <Button variant="outline" disabled={busy || !ownerAuthorized} onClick={async () => {
        if (!await replaceDraft("Review the selected larger GitHub source in place of the unsaved draft?")) return
        action(() => reviewGithubArtifact(controller, githubSelection))
      }}>Review larger source</Button>}
    {(artifactDraft || artifactStaged) && <p className="text-sm" aria-label="Verified artifact inventory">
      {artifactDraft ? controller.artifactReview!.files.length : controller.compactCandidate!.files.length} files · {artifactDraft ? "Ready to validate bytes and stage" : "Verified on host; editor not available for this source"}
    </p>}
    {githubReview && <p className="text-muted-foreground text-xs"
      aria-label="GitHub source changes">
      {githubReview.repository} @ {githubReview.commit.slice(0, 12)} · Changed: {githubReview.changed.join(", ")} · Dependencies: {githubReview.dependencies} · Build: {githubReview.buildRequired ? "required" : "none"} · Frontend files: {githubReview.extraCount} · Binary assets: {githubReview.assetCount}
      {(githubReview.dependencies > 0 || githubReview.buildRequired) &&
        " · Staging only; package installation/build requires separate approval."}
    </p>}
    {shows("files") && <label className="grid gap-1 text-sm">Load local Node files
      <Input type="file" aria-label="Load local Node files" multiple accept=".json,.mjs"
        disabled={busy || (standalone && !ownerAuthorized)}
        onChange={async event => {
          const picked = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ""
          if (!picked.length || !await replaceDraft("Replace the unsaved draft with the selected local files?")) return
          action(async () => {
            const files = await readLocalNodeFiles(picked)
            controller.setArtifactReview(null); controller.setCompactCandidate(null)
            setManifest(files.manifest)
            setLockfile(files.lockfile)
            setSource(files.source)
            setSourceOrigin("local")
            setExtraFiles({})
            setAssetFiles({})
            setApproved(false)
            setBuildCheck(null)
            setPlan(null)
            setPreview(null)
            setExecutionEnabled(false)
            setEditorDirty(true)
            setGithubReview(null)
            setDependencyReview(null)
            setMessage("Three Node files loaded into the editor. Validate and stage to save a candidate.")
          })
        }} />
    </label>}
    {shows("folder") && <label className="grid gap-1 text-sm">Load Node project folder
      <Input type="file" aria-label="Load Node project folder" multiple
        ref={element => { if (element) element.setAttribute("webkitdirectory", "") }}
        disabled={busy || (standalone && !ownerAuthorized)}
        onChange={event => {
          const chosen = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ""
          if (!chosen.length) return
          void loadLocalBundle(() => readLocalNodeFolder(chosen), () => readLocalNodeArtifactFolder(chosen), "Local project folder")
        }} />
    </label>}
    {shows("zip") && <label className="grid gap-1 text-sm">Load Node project ZIP
      <Input type="file" aria-label="Load Node project ZIP" accept=".zip,application/zip" disabled={busy || (standalone && !ownerAuthorized)}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ""
          if (file) void loadLocalBundle(() => readLocalNodeZip(file), () => readLocalNodeArtifactZip(file), "Local project ZIP")
        }} />
    </label>}
    {standalone && !sourceUnavailable && <p className="text-sm text-muted-foreground">
      {lockfile.trim() ? "3 core files" : "2 core files · npm lock missing"}
      {extraNames.length > 0 && <> · <span aria-label="Imported frontend files">{extraNames.length} additional source {extraNames.length === 1 ? "file" : "files"}</span></>}
      {assetNames.length > 0 && <> · <span aria-label="Imported binary assets">{assetNames.length} binary {assetNames.length === 1 ? "asset" : "assets"}</span></>}
    </p>}
    <div className={standalone ? "flex flex-wrap items-center gap-2" : "contents"}>
    {standalone ? <Dialog>
      <DialogTrigger render={<Button ref={editButton} variant="outline" disabled={busy || !ownerAuthorized || sourceUnavailable} />}>Edit source files</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit source files</DialogTitle>
          <DialogDescription>Changes are saved to the draft until you stage it.</DialogDescription>
        </DialogHeader>
        <div className="max-h-80 space-y-3 overflow-y-auto">{editors}
          {extraNames.length > 0 && <section aria-label="Additional source file names"><h3 className="font-medium">Additional source files</h3>
            <ul className="divide-y text-sm">{extraNames.map(name => <li className="break-all py-1" key={name}>{name}</li>)}</ul>
          </section>}
          {assetNames.length > 0 && <section aria-label="Binary asset names"><h3 className="font-medium">Binary assets</h3>
            <ul className="divide-y text-sm">{assetNames.map(name => <li className="break-all py-1" key={name}>{name}</li>)}</ul>
          </section>}
        </div>
      </DialogContent>
    </Dialog> : <details data-testid="node-source-editors" className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Edit package.json, package-lock.json & server.mjs
      </summary>
      <div className="mt-3 space-y-3">
        {editors}
      </div>
    </details>}
    <NodeRuntimeConfigView controller={controller} dialog={standalone} />
    {!standalone && <>
    <p className="text-muted-foreground text-xs" aria-label="Imported frontend files">
      Extra source files: {Object.keys(extraFiles).length ?
        Object.keys(extraFiles).sort().join(", ") : "none"}
    </p>
    <p className="text-muted-foreground text-xs" aria-label="Imported binary assets">
      Binary assets: {Object.keys(assetFiles).length ?
        Object.keys(assetFiles).sort().join(", ") : "none"}
    </p></>}
    {!guidedDetails && !sourceUnavailable && (extraNames.length > 0 || assetNames.length > 0) &&
      <Button variant="outline"
      disabled={busy || (standalone && !ownerAuthorized)} onClick={async () => {
        if (standalone && !await confirmation.confirm({
          title: "Clear imported files", description: "Remove additional source files and binary assets from the draft only? Staged and running releases are unchanged.",
          confirmLabel: "Clear draft files", destructive: true,
        })) return
        setExtraFiles({})
        setAssetFiles({})
        setSourceOrigin("edited")
        setEditorDirty(true)
        setApproved(false)
        setGithubReview(null)
        setDependencyReview(null)
        setBuildReview(null)
        setPlan(null)
      }}>{standalone ? "Clear imported draft files" : "Clear imported frontend files"}</Button>}
    </div>
    {!sourceUnavailable && !lockfile.trim() && <p className="text-sm text-muted-foreground">Resolve npm lock in Dependencies &amp; build before staging this draft.</p>}
    {standalone && !sourceUnavailable && selected.candidateRelease && !editorDirty && <p className="text-sm text-muted-foreground">No unstaged changes.</p>}
    {!guidedDetails && <div className="flex flex-wrap gap-2">
      <Button disabled={busy || !ownerAuthorized || Boolean(localAttempt) || (!artifactDraft && (sourceUnavailable || !lockfile.trim())) || (!!selected.candidateRelease && !editorDirty)}
        onClick={() => action(async () => {
          await stageCandidateSource(controller)
        })}>Validate and stage source</Button>
      {localAttempt && <Button variant="outline" disabled={busy || !ownerAuthorized}
        onClick={() => action(() => confirmReviewedArtifact(controller))}>Check staged source</Button>}
      {(!standalone || editorDirty || sourceOrigin !== "staged") && <Button ref={loadButton} variant="outline" disabled={busy || !ownerAuthorized || !selected.candidateRelease}
        onClick={async event => {
          const trigger = event.currentTarget
          const viaKeyboard = event.detail === 0 && trigger.ownerDocument.activeElement === trigger
          if (!await replaceDraft("Discard unsaved edits and load the current staged source?")) return
          if (standalone && viaKeyboard) keyboardLoad.current = trigger
          action(() => loadCandidateSource(controller))
        }}>Load staged source</Button>}
      {(!standalone || selected.previousCandidate) && <Button variant="outline" disabled={busy || !ownerAuthorized || !selected.previousCandidate}
        onClick={() => action(async () => {
          await restoreCandidateSource(controller)
        })}>Restore previous candidate</Button>}
    </div>}
    {!guidedDetails && standalone && selected.previousCandidate && <p className="text-xs text-muted-foreground">Restoring a source candidate does not roll back the running application or discard an unsaved draft.</p>}
    {confirmation.dialog}
  </>
  if (standalone && sourcePending) return <WorkspaceCard title="Source files" description="Staged candidate">
    <HostingLoading label="Loading staged source…" panel />
  </WorkspaceCard>
  if (standalone) return <WorkspaceCard title="Source files" description={editorDirty ? "Unsaved draft — stage to save changes" : origin}>{content}<NodeFeedback controller={controller} showDiagnostics={false} scope="source" /></WorkspaceCard>
  return <details id="node-source" data-testid="node-source-panel" aria-label="Node source editor" className="rounded-lg border">
    <summary className="cursor-pointer px-4 py-3 font-semibold">
      Source files <span className="ml-2 text-xs font-normal text-muted-foreground">{origin}</span>
    </summary>
    <div className="space-y-3 border-t p-4">{content}</div>
  </details>
}
