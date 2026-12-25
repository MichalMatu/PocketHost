import { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import * as React from "react"
import { z } from "zod"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { GitHubDirectoryReview } from "./github-directory-review"
import { hasPythonRootSourceMarkers } from "../../../../../../src/shared/python-source-plan"
import { projectAnalysisSchema } from "./github-project-analysis-schema"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ProjectBack, ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RefreshStatus } from "@/components/refresh-status"
import { useHostingToast } from "@/app/use-hosting-toast"

const statusSchema = z.object({ configured: z.boolean(), login: z.string().nullable() }).strict()
const inventorySchema = statusSchema.extend({
  repositories: z.array(z.object({ name: z.string(), private: z.boolean() })).max(500),
  complete: z.boolean(),
}).strict()
const branchesSchema = z.object({
  branches: z.array(z.object({ name: z.string(), commit: z.string().regex(/^[a-f0-9]{40}$/) })).max(500),
  complete: z.boolean(),
}).strict()
const directorySchema = z.object({
  commit: z.string(), directory: z.string(), directories: z.array(z.string()), markers: z.array(z.string()),
}).strict()
const analyzedDirectorySchema = directorySchema.extend({ analysis: projectAnalysisSchema }).strict()

async function request(input?: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(input ? "/api/v1/termux-admin" : "/api/v1/termux-admin?mode=github-account", {
    method: input ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(input ? 30000 : 10000)]) : AbortSignal.timeout(input?.name === "analyze" ? 50000 : 30000),
    ...(input ? { headers: { "Content-Type": "application/json", "X-Pockethost-Intent": "termux-admin" },
      body: JSON.stringify({ action: "github-account", ...input }) } : {}),
  })
  if (!response.ok) throw Error("github-unavailable")
  return response.json()
}

export async function readGitHubBranches(repository: string, signal?: AbortSignal) {
  return branchesSchema.parse(await request({ name: "branches", path: repository }, signal))
}

function parseRepositoryLink(value: string) {
  const match = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,37})\/([A-Za-z0-9_-][A-Za-z0-9._-]{0,99})(?:\/tree\/([A-Za-z0-9][A-Za-z0-9._-]{0,69})((?:\/[A-Za-z0-9._-]{1,80}){1,12})?)?\/?$/.exec(value.trim())
  if (!match) return null
  const ref = match[3] ?? ""
  if (ref.includes("..") || ref.endsWith(".") || ref.endsWith(".lock")) return null
  const exact = /^[a-f0-9]{40}$/.test(ref)
  const directory = match[4]?.slice(1) ?? ""
  if (directory && (!exact || directory.length > 240 || directory.split("/").some(part => part === "." || part === ".."))) return null
  return { repository: match[1] + "/" + match[2], commit: exact ? ref : "", branch: exact ? "" : ref, directory }
}

export function GitHubAccountPanel({ refreshToken, onboarding = false, autoLoadRepositories = false, singleBranchShortcut = false, autoAnalyzeProject = false, sourcePickerBack, initialRepositoryLink = "", onManageConnection, onSelectNode, onSelectPython, onSelectStatic, onSelectAgent }: {
  refreshToken: number; onboarding?: boolean; autoLoadRepositories?: boolean; singleBranchShortcut?: boolean; autoAnalyzeProject?: boolean; initialRepositoryLink?: string; onManageConnection?: () => void
  sourcePickerBack?: () => void
  onSelectAgent?: (repository: string) => void
  onSelectNode?: (selection: GitHubNodeSelection) => void
  onSelectPython?: (selection: Pick<GitHubNodeSelection, "repository" | "commit" | "directory">) => void
  onSelectStatic?: (selection: Pick<GitHubNodeSelection, "repository" | "commit" | "directory">) => void
}) {
  const [status, setStatus] = React.useState<z.infer<typeof statusSchema> | null>(null)
  const [inventory, setInventory] = React.useState<z.infer<typeof inventorySchema> | null>(null)
  const [branches, setBranches] = React.useState<z.infer<typeof branchesSchema> | null>(null)
  const [directory, setDirectory] = React.useState<z.infer<typeof directorySchema> | null>(null)
  const [analysis, setAnalysis] = React.useState<z.infer<typeof projectAnalysisSchema> | null>(null)
  const protectedEntry = isProtectedPanelEntry(React.useContext(PanelAuthContext)?.status)
  const [token, setToken] = React.useState("")
  const [filter, setFilter] = React.useState("")
  const [repositorySource, setRepositorySource] = React.useState<"account" | "link">(initialRepositoryLink ? "link" : "account")
  const [repo, setRepo] = React.useState("")
  const [repositoryLink, setRepositoryLink] = React.useState(initialRepositoryLink)
  const [pinnedSource, setPinnedSource] = React.useState<{ commit: string; directory: string } | null>(null)
  const [linkError, setLinkError] = React.useState(false)
  const [branchLinkError, setBranchLinkError] = React.useState("")
  const [branch, setBranch] = React.useState("")
  const [subdirectories, setSubdirectories] = React.useState(false)
  const commit = branches?.branches.find(item => item.name === branch)?.commit ?? pinnedSource?.commit ?? ""
  const [reading, setReading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [analysisUnavailable, setAnalysisUnavailable] = React.useState(false)
  const [failedDirectory, setFailedDirectory] = React.useState<{ repository: string; commit: string; directory: string } | null>(null)
  const retryFolder = failedDirectory?.repository === repo && failedDirectory.commit === commit ? failedDirectory.directory : null
  const inFlight = React.useRef(false)
  const notify = useHostingToast()
  const clearBrowse = () => { onSelectAgent?.(""); setRepo(""); setPinnedSource(null); setBranch(""); setBranches(null); setDirectory(null); setAnalysis(null) }

  React.useEffect(() => {
    if (inFlight.current) return
    const controller = new AbortController()
    void Promise.resolve().then(() => { if (!controller.signal.aborted) setReading(true) })
    void request(undefined, controller.signal).then(raw => statusSchema.parse(raw)).then(async value => {
      if (controller.signal.aborted || inFlight.current) return
      setStatus(value); setFailed(false)
      setInventory(previous => previous?.login === value.login && value.configured ? previous : null)
      if (!value.configured) { onSelectAgent?.(""); setRepo(""); setPinnedSource(null); setBranch(""); setBranches(null); setDirectory(null); setAnalysis(null) }
      if (autoLoadRepositories && onboarding && value.configured) {
        const result = inventorySchema.parse(await request({ name: "inspect" }, controller.signal))
        if (controller.signal.aborted || inFlight.current) return
        if (!result.configured || result.login !== value.login) throw Error("github-account-changed")
        setInventory(result)
      }
    }).catch(() => { if (!controller.signal.aborted) { setFailed(true); onSelectAgent?.("") } })
      .finally(() => { if (!controller.signal.aborted) setReading(false) })
    return () => controller.abort()
  }, [refreshToken, autoLoadRepositories, onboarding, onSelectAgent])

  async function readProjectDirectory(input: Record<string, string>) {
    if (autoAnalyzeProject) {
      try {
        const { analysis: analyzed, ...selected } = analyzedDirectorySchema.parse(await request({ ...input, name: "analyze" }))
        if (selected.commit !== input.destination || selected.directory !== input.root) throw Error("stale-analysis")
        setDirectory(selected)
        setAnalysis(analyzed)
        return
      } catch {
        // Keep browsing usable even if a manifest is invalid or analysis is unconfirmed.
        setAnalysisUnavailable(true)
      }
    }
    try {
      const selected = directorySchema.parse(await request(input))
      if (selected.commit !== input.destination || selected.directory !== input.root) throw Error("stale-directory")
      setDirectory(selected)
    } catch (error) {
      // The previous directory is not the one the user just selected.
      setDirectory(null)
      setFailedDirectory({ repository: input.path!, commit: input.destination!, directory: input.root! })
      throw error
    }
  }

  async function act(input: Record<string, string>, requestedBranch = "") {
    if (inFlight.current || reading) return
    inFlight.current = true; setBusy(true)
    setAnalysis(null); setAnalysisUnavailable(false); setBranchLinkError(""); setFailedDirectory(null)
    notify(input.name === "analyze" ? "Analyzing project" : "Reading GitHub")
    try {
      const raw = input.name === "directory" ? null : await request(input)
      if (input.name === "connect" || input.name === "inspect") {
        const value = inventorySchema.parse(raw)
        setStatus({ configured: value.configured, login: value.login })
        setInventory(value); clearBrowse(); setFailed(false)
        notify("GitHub connection verified", "success")
      } else if (input.name === "disconnect") {
        setStatus(statusSchema.parse(raw)); setInventory(null); clearBrowse(); setFailed(false)
        notify("GitHub connection removed", "success")
      } else if (input.name === "branches") {
        const value = branchesSchema.parse(raw)
        setBranches(value); setBranch(""); setDirectory(null)
        const matches = requestedBranch ? value.branches.filter(item => item.name === requestedBranch) : []
        const only = requestedBranch ? (matches.length === 1 ? matches[0] : undefined) :
          singleBranchShortcut && value.complete && value.branches.length === 1 ? value.branches[0] : undefined
        if (requestedBranch && !only) {
          setBranchLinkError(value.complete
            ? "The linked branch was not found. Choose a branch from this repository."
            : "The linked branch could not be verified in the partial list. Choose a branch from the list.")
        }
        if (only) {
          setBranch(only.name)
          await readProjectDirectory({ name: "directory", path: input.path!, destination: only.commit, root: "" })
        }
      } else if (input.name === "directory") {
        await readProjectDirectory(input)
      } else if (input.name === "analyze") {
        const value = analyzedDirectorySchema.parse(raw)
        if (value.commit !== input.destination || value.directory !== input.root) throw Error("stale-analysis")
        setAnalysis(value.analysis)
        notify("Project analysis complete", "success")
      }
    } catch {
      if (input.name === "connect" || input.name === "disconnect" || input.name === "inspect") {
        setInventory(null); clearBrowse(); setFailed(true)
      }
      if (autoAnalyzeProject && input.name === "analyze") setAnalysisUnavailable(true)
      notify("GitHub operation failed or could not be confirmed", "warning")
    } finally {
      setToken(""); inFlight.current = false; setBusy(false)
    }
  }

  const disabled = busy || reading
  const pythonSourceOnly = Boolean(onboarding && onSelectPython && !autoAnalyzeProject && !onSelectNode && !onSelectStatic && !onSelectAgent)
  const mixedRuntime = autoAnalyzeProject && directory?.markers.includes("package.json") &&
    hasPythonRootSourceMarkers(directory.markers)
  const pythonReview = autoAnalyzeProject && analysis?.type === "python"
  const sourcePicker = Boolean(sourcePickerBack && onboarding && autoAnalyzeProject && !onSelectAgent)
  const connectionActions = <div className="flex flex-wrap gap-2">
    <Button variant={sourcePicker ? "outline" : "default"} disabled={disabled || !status?.configured} onClick={() => void act({ name: "inspect" })}>{inventory ? "Refresh repositories" : "Load repositories"}</Button>
    {onManageConnection && <Button variant="outline" disabled={disabled} onClick={onManageConnection}>Manage GitHub connection</Button>}
    {onSelectAgent && status?.configured && <a className="underline self-center" href="https://github.com/new" target="_blank" rel="noreferrer">Create private repository</a>}
  </div>
  const repos = inventory?.repositories.filter(item => (!onSelectAgent || item.private) && item.name.toLowerCase().includes(filter.toLowerCase())) ?? []
  function chooseRepository(value: string) {
    setRepo(value); setPinnedSource(null); setBranches(null); setBranch(""); setDirectory(null)
    if (onSelectAgent) onSelectAgent(value)
    else if (value) void act({ name: "branches", path: value })
  }
  function openRepositoryLink(event: React.FormEvent) {
    event.preventDefault()
    if (disabled || !status?.configured) return
    const source = parseRepositoryLink(repositoryLink)
    if (!source) {
      setLinkError(true)
      return
    }
    setLinkError(false)
    const { repository, commit: sha, branch: linkedBranch, directory: root } = source
    setRepo(repository); setPinnedSource(sha ? { commit: sha, directory: root } : null); setBranches(null); setBranch(""); setDirectory(null)
    if (sha) void act({ name: "directory", path: repository, destination: sha, root })
    else void act({ name: "branches", path: repository }, linkedBranch)
  }
  function chooseDirectory(value: string, sha = commit) {
    void act({ name: "directory", path: repo, destination: sha, root: value })
  }

  // The account picker and a pasted link are alternative inputs to the same pinned source review.
  const separateSources = Boolean(sourcePicker && status?.configured)
  const repositoryLinkForm = <form className={sourcePicker ? "flex flex-wrap items-end gap-2" : "space-y-2"} onSubmit={openRepositoryLink}>
      <label className={sourcePicker ? "grid min-w-0 basis-full gap-1 text-sm sm:flex-1" : "grid gap-1 text-sm"}>Repository URL
        <Input type="text" inputMode="url" maxLength={440} placeholder="https://github.com/owner/repository"
          value={repositoryLink} disabled={disabled} aria-invalid={linkError} aria-describedby={linkError ? "github-repository-link-error" : undefined}
          onChange={event => { setRepositoryLink(event.target.value); setLinkError(false); if (sourcePicker && repo) { clearBrowse(); setAnalysisUnavailable(false); setSubdirectories(false) }; setBranchLinkError("") }} />
      </label>
      <Button type="submit" disabled={disabled || !repositoryLink.trim()}>Review repository</Button>
      {linkError && <p id="github-repository-link-error" role="status" className="basis-full text-sm text-muted-foreground">
        Enter a GitHub repository link, a branch link, or an exact commit link. For a subdirectory, use a link pinned to an exact commit.
      </p>}
    </form>
  const inventoryPicker = <>
      {inventory && !sourcePicker && !onSelectAgent && !pythonSourceOnly && <p className="text-sm">{inventory.repositories.length} accessible repositories{inventory.complete ? "" : " · partial list"}</p>}
      {inventory && <><label className="grid gap-1 text-sm">Filter repositories{sourcePicker && <span className="text-xs text-muted-foreground">{inventory?.repositories.length} accessible{inventory?.complete ? "" : " · partial list"}</span>}
        <Input value={filter} disabled={disabled} onChange={event => setFilter(event.target.value)} />
      </label>
      <Select value={repo || null} disabled={disabled || !repos.length} onValueChange={value => chooseRepository(value ?? "")}>
        <SelectTrigger aria-label="Repository" className="w-full"><SelectValue placeholder="Select repository">{repo || (onSelectAgent ? "Select private repository" : "Select repository")}</SelectValue></SelectTrigger>
        <SelectContent>{repos.map(item => <SelectItem key={item.name} value={item.name}>
          {item.name} · {item.private ? "Private" : "Public"}
        </SelectItem>)}</SelectContent>
      </Select></>}
  </>

  const body = <section aria-label="GitHub repository access" className={onboarding ? "space-y-3" : "space-y-3 border-t pt-3"}>
    {(!separateSources || failed || reading || busy) && (!pythonSourceOnly || !inventory || busy) && <RefreshStatus pageRead pending={reading || (onboarding && busy)}>
      <span>
        <span>{failed ? "GitHub connection unconfirmed" : inventory ? "GitHub connection verified" :
          status?.configured ? "GitHub configured locally · not verified" : status ? "GitHub not connected" :
            reading ? "Reading GitHub status…" : "GitHub status unavailable"}</span>
        {(!onboarding || onSelectAgent) && status?.login && <> · <span>Account: {status.login}</span></>}
      </span>
    </RefreshStatus>}
    {!separateSources && onboarding && !onSelectAgent && !pythonSourceOnly && status?.login && <p className="text-sm">Account: {status.login}</p>}
    {onboarding ? onSelectAgent && !status?.configured ? <>
      {!reading && !failed && status && <a className="underline" href="/github">Connect GitHub</a>}
    </> : pythonSourceOnly && inventory ? null : separateSources ? null : connectionActions : <>
    {protectedEntry ? <>
      <p className="text-sm text-muted-foreground">Connect or disconnect GitHub on the local panel.</p>
      <Button type="button" variant="outline" disabled={disabled || failed || !status?.configured} onClick={() => void act({ name: "inspect" })}>Test connection</Button>
    </> : <form className="space-y-2" onSubmit={event => {
      event.preventDefault()
      if (!disabled && !failed && token.trim()) void act({ name: "connect", content: token.trim() })
    }}>
    <div className="grid gap-1">
      <label htmlFor="github-token" className="text-sm">Fine-grained GitHub token</label>
      <Input id="github-token" type="password" autoComplete="off" value={token} disabled={busy}
        onChange={event => setToken(event.target.value)} />
      <p className="text-sm">
        Step 1: <a className="font-semibold underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create token on GitHub</a>
      </p>
      <p className="text-xs text-muted-foreground">
        Choose a name, owner and expiry. Select the repositories you need, including your private Agent repository. Set Contents: Read-only (Metadata is read-only by default). Generate the token, paste it above and Connect, then Test connection.
      </p>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={disabled || failed || !token.trim()}>Connect</Button>
      <Button type="button" variant="outline" disabled={disabled || failed || !status?.configured} onClick={() => void act({ name: "inspect" })}>Test connection</Button>
      <Button type="button" variant="outline" disabled={disabled || failed || !status?.configured} onClick={() => void act({ name: "disconnect" })}>Disconnect</Button>
    </div>
    </form>}
    </>}
    {separateSources && sourcePicker && <>
      <ProjectWorkspacePanel value="account">
        {status?.login && <p className="text-sm text-muted-foreground">Account: {status.login}</p>}
        {inventoryPicker}
        {connectionActions}
      </ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="link">{repositoryLinkForm}</ProjectWorkspacePanel>
    </>}
    {!sourcePicker && autoAnalyzeProject && onboarding && !onSelectAgent && status?.configured && repositoryLinkForm}


    {((!separateSources && inventory) || (autoAnalyzeProject && repo && status?.configured && !onSelectAgent)) &&
      (!onSelectAgent || (status?.configured && !failed)) && <div className="space-y-3">
      {!separateSources && inventoryPicker}
      {onSelectAgent && repos.length === 0 && <p className="text-xs text-muted-foreground">No matching private repositories. Refresh the list after creating one.</p>}
      {!onSelectAgent && repo && !branches && <Button variant="outline" disabled={disabled} onClick={() => void act({ name: "branches", path: repo })}>Load branches</Button>}
      {branches && !(sourcePicker && branches.complete && branches.branches.length === 1 && branch && directory) && <>
        <Select value={branch || null} disabled={disabled || !branches.branches.length} onValueChange={value => {
          const name = value ?? ""; setBranch(name); setDirectory(null); setBranchLinkError("")
          const sha = branches.branches.find(item => item.name === name)?.commit
          if (sha) chooseDirectory("", sha)
        }}>
          <SelectTrigger aria-label="Branch" className={sourcePicker ? "w-full sm:w-64" : "w-full"}><SelectValue placeholder="Select branch">
            {branch}
          </SelectValue></SelectTrigger>
          <SelectContent>{branches.branches.map(item => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
        </Select>
        {!branches.complete && <p className="text-xs text-muted-foreground">Partial branch list.</p>}
        {branchLinkError && <p role="status" className="text-sm text-muted-foreground">{branchLinkError}</p>}
      </>}
      {retryFolder !== null && !directory && <p role="status" className="text-sm text-muted-foreground">
        Could not load {retryFolder ? <code className="break-all">{retryFolder}</code> : "the repository root"}. Load directory to retry the same folder.
      </p>}
      {commit && !directory && <Button variant="outline" disabled={disabled}
        onClick={() => chooseDirectory(retryFolder ?? (branch ? "" : pinnedSource?.directory ?? ""))}>Load directory</Button>}
      {directory && <GitHubDirectoryReview directory={directory}
        pythonSourceOnly={Boolean(pythonSourceOnly)} sourcePicker={Boolean(sourcePicker)} branch={branch}
        disabled={disabled} subdirectories={subdirectories} setSubdirectories={setSubdirectories}
        onSelectPython={onSelectPython} onSelectNode={onSelectNode} chooseDirectory={chooseDirectory}
        onboarding={onboarding} onSelectStatic={onSelectStatic} repo={repo}
        autoAnalyzeProject={autoAnalyzeProject} analysisUnavailable={analysisUnavailable} act={act}
        mixedRuntime={Boolean(mixedRuntime)} pythonReview={Boolean(pythonReview)} analysis={analysis} />}
    </div>}
    {pythonSourceOnly && inventory && <div className="space-y-2 border-t pt-3">
      {!inventory.complete && <p className="text-xs text-muted-foreground">Partial repository list.</p>}
      {connectionActions}
    </div>}
  </section>
  if (!sourcePicker) return body
  return <ProjectWorkspace label="Repository source" tabs={[["account", "My repositories"], ["link", "GitHub link"]]}
    value={repositorySource} disabled={disabled || !status?.configured} summary={null}
    onTab={value => {
      if (disabled || (value !== "account" && value !== "link") || value === repositorySource) return
      clearBrowse()
      setAnalysisUnavailable(false); setSubdirectories(false); setLinkError(false)
      setRepositorySource(value)
    }}>
    <WorkspaceCard title={repositorySource === "account" ? "Choose repository" : "Import from GitHub"}
      action={<ProjectBack label="Add project" onBack={() => sourcePickerBack?.()} />}>
      {body}
    </WorkspaceCard>
  </ProjectWorkspace>
}
