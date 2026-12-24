import * as React from "react"
import type { z } from "zod"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { GitHubProjectReview } from "./github-project-review"
import { hasPythonRootSourceMarkers } from "../../../../../../src/shared/python-source-plan"
import { parseNodeDirectEntrypoint } from "../../../../../../src/shared/node-dependency-plan"
import type { projectAnalysisSchema } from "./github-project-analysis-schema"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

type Selection = Pick<GitHubNodeSelection, "repository" | "commit" | "directory">
type Props = {
  directory: { commit: string; directory: string; directories: string[]; markers: string[] }
  pythonSourceOnly: boolean; sourcePicker: boolean; branch: string; disabled: boolean
  subdirectories: boolean; setSubdirectories: React.Dispatch<React.SetStateAction<boolean>>
  onSelectPython?: (selection: Selection) => void; onSelectStatic?: (selection: Selection) => void
  onSelectNode?: (selection: GitHubNodeSelection) => void
  chooseDirectory: (directory: string) => void; onboarding: boolean; repo: string
  autoAnalyzeProject: boolean; analysisUnavailable: boolean
  act: (input: Record<string, string>) => Promise<void>
  mixedRuntime: boolean; pythonReview: boolean
  analysis: z.infer<typeof projectAnalysisSchema> | null
}

export function GitHubDirectoryReview({ directory, pythonSourceOnly, sourcePicker, branch, disabled, subdirectories, setSubdirectories, onSelectPython, onSelectNode, chooseDirectory, onboarding, onSelectStatic, repo, autoAnalyzeProject, analysisUnavailable, act, mixedRuntime, pythonReview, analysis }: Props) {
  const directEntrypoint = analysis?.type === "node" ? parseNodeDirectEntrypoint(analysis.start) : null
  return (
      <div className={pythonSourceOnly ? "grid min-w-0 gap-3 border-t pt-3" : "space-y-2"}>
        {sourcePicker ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground" title={directory.commit}>
          {branch && <span>Branch: {branch}</span>}
          <span>Folder: {directory.directory || "/"}</span>
          {directory.directories.length > 0 && <Button variant="ghost" size="sm" type="button" disabled={disabled}
            aria-expanded={subdirectories} onClick={() => setSubdirectories(open => !open)}>
            {subdirectories ? "Hide folders" : "Choose folder"}
          </Button>}
        </div> : <p className={pythonSourceOnly ? "text-sm break-all" : "text-sm"}>Directory: {directory.directory || "/"}{!pythonSourceOnly && <> · <code>{directory.commit.slice(0, 12)}</code></>}</p>}
        {!pythonSourceOnly && !sourcePicker && <p className="text-sm text-muted-foreground">Detected files: {directory.markers.join(", ") || "none"}</p>}
        {onSelectPython && !onSelectNode && !directory.directory && directory.directories.length > 0 &&
          <Button variant="outline" type="button" disabled={disabled} aria-expanded={subdirectories}
            onClick={() => setSubdirectories(open => !open)}>{subdirectories ? "Hide subdirectories" : "Choose subdirectory"}</Button>}
        {(sourcePicker ? Boolean(directory.directory || subdirectories) : (directory.directory || onSelectNode || !onSelectPython || subdirectories)) && <>
          {directory.directory && <Button variant="outline" disabled={disabled} onClick={() => chooseDirectory(directory.directory.split("/").slice(0, -1).join("/"))}>Parent directory</Button>}
          <Select disabled={disabled || !directory.directories.length} value={null} onValueChange={value => { if (value) chooseDirectory(value) }}>
            <SelectTrigger aria-label="Project directory" className={sourcePicker ? "w-full sm:w-64" : "w-full"}><SelectValue placeholder="Open subdirectory" /></SelectTrigger>
            <SelectContent>{directory.directories.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
          </Select>
        </>}
        {onboarding && <>
          <div className="flex flex-wrap gap-2">
            {!sourcePicker && onSelectStatic && directory.markers.includes("index.html") && <Button disabled={disabled}
              onClick={() => onSelectStatic({ repository: repo, commit: directory.commit, directory: directory.directory })}>Review static website setup</Button>}
            {!sourcePicker && onSelectPython && (!autoAnalyzeProject || analysisUnavailable || hasPythonRootSourceMarkers(directory.markers)) && <Button disabled={disabled}
              onClick={() => onSelectPython({ repository: repo, commit: directory.commit, directory: directory.directory })}>{onSelectNode ? "Review Python setup" : pythonSourceOnly ? "Review configuration" : "Continue to configuration"}</Button>}
            {!pythonSourceOnly && (!autoAnalyzeProject || analysisUnavailable) && <Button variant="outline" disabled={disabled}
              onClick={() => void act({ name: "analyze", path: repo, destination: directory.commit, root: directory.directory })}>
              {autoAnalyzeProject ? "Retry project analysis" : "Analyze project"}
            </Button>}
          </div>
          {autoAnalyzeProject && analysisUnavailable && <p role="status" className="text-sm text-muted-foreground">
            Project type could not be verified. You can try again or choose another directory.
          </p>}
          {mixedRuntime && <p className="text-sm">
            This directory has Node.js and Python files. Choose the server runtime; a package.json may only be for frontend tooling.
          </p>}
          {pythonReview && <p className="text-sm">Python files detected. Review the entrypoint and settings before starting.</p>}
          {analysis && !pythonReview && <GitHubProjectReview analysis={analysis} compact={sourcePicker} />}
          {analysis?.type === "static" && onSelectNode && !onSelectStatic && <p className="text-sm text-muted-foreground">
            This looks like a static website. Use Static website in Add project to upload the folder or ZIP.
          </p>}
          <div className="flex flex-wrap items-center gap-2">
          {analysis?.type === "node" && !analysis.blockers.length && onSelectNode && <Button disabled={disabled}
            onClick={() => onSelectNode({ repository: repo, commit: directory.commit, directory: directory.directory,
              ...(directEntrypoint && directEntrypoint !== "server.mjs" ? { artifactOnly: true as const } : {}) })}>{sourcePicker ? "Continue to configuration" : autoAnalyzeProject ? "Review Node.js setup" : "Continue to application setup"}</Button>}
          {sourcePicker && <>
            {onSelectStatic && directory.markers.includes("index.html") && <Button
              variant={analysis?.type === "static" && !hasPythonRootSourceMarkers(directory.markers) ? "default" : "ghost"}
              disabled={disabled}
              onClick={() => onSelectStatic({ repository: repo, commit: directory.commit, directory: directory.directory })}>
              {analysis?.type === "static" && !hasPythonRootSourceMarkers(directory.markers) ? "Continue to configuration" : "Import as static website instead"}
            </Button>}
            {onSelectPython && hasPythonRootSourceMarkers(directory.markers) && <Button
              variant={pythonReview ? "default" : "outline"} disabled={disabled}
              onClick={() => onSelectPython({ repository: repo, commit: directory.commit, directory: directory.directory })}>
              {pythonReview ? "Continue to configuration" : "Review as Python"}
            </Button>}
          </>}
          {analysis?.type === "node" && analysis.blockers.length === 1 && analysis.blockers[0] === "npm-lockfile-required" &&
            !analysis.locks.length && (analysis.packageManager === "npm" || analysis.declaredManager === null) && onSelectNode && <>
            <p className="text-sm text-muted-foreground">Prepare an npm draft without a lockfile. Resolve and review the lock before staging; no packages will be installed.</p>
            <Button variant="outline" disabled={disabled} onClick={() => onSelectNode({ repository: repo, commit: directory.commit, directory: directory.directory, draftWithoutLock: true })}>Prepare npm draft</Button>
          </>}
          </div>
        </>}
      </div>
  )
}
