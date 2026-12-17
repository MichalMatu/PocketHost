import * as React from "react"
import { z } from "zod"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { GitHubProjectReview } from "./github-project-review"
import { projectAnalysisSchema } from "./github-project-analysis-schema"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
  const match = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,37})\/([A-Za-z0-9_-][A-Za-z0-9._-]{0,99})(?:\/tree\/([a-f0-9]{40}))?\/?$/.exec(value.trim())
  return match ? { repository: match[1] + "/" + match[2], commit: match[3] ?? "" } : null
}

export function GitHubAccountPanel({ refreshToken, onboarding = false, autoLoadRepositories = false, singleBranchShortcut = false, autoAnalyzeProject = false, onManageConnection, onSelectNode, onSelectPython, onSelectStatic, onSelectAgent }: {
  refreshToken: number; onboarding?: boolean; autoLoadRepositories?: boolean; singleBranchShortcut?: boolean; autoAnalyzeProject?: boolean; onManageConnection?: () => void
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
  const [token, setToken] = React.useState("")
  const [filter, setFilter] = React.useState("")
  const [repo, setRepo] = React.useState("")
  const [repositoryLink, setRepositoryLink] = React.useState("")
  const [pinnedCommit, setPinnedCommit] = React.useState("")
  const [linkError, setLinkError] = React.useState(false)
  const [branch, setBranch] = React.useState("")
  const [subdirectories, setSubdirectories] = React.useState(false)
  const commit = branches?.branches.find(item => item.name === branch)?.commit ?? pinnedCommit
  const [reading, setReading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [analysisUnavailable, setAnalysisUnavailable] = React.useState(false)
  const inFlight = React.useRef(false)
  const notify = useHostingToast()
  const clearBrowse = () => { onSelectAgent?.(""); setRepo(""); setPinnedCommit(""); setBranch(""); setBranches(null); setDirectory(null); setAnalysis(null) }

  React.useEffect(() => {
    if (inFlight.current) return
    const controller = new AbortController()
    void Promise.resolve().then(() => { if (!controller.signal.aborted) setReading(true) })
    void request(undefined, controller.signal).then(raw => statusSchema.parse(raw)).then(async value => {
      if (controller.signal.aborted || inFlight.current) return
      setStatus(value); setFailed(false)
      setInventory(previous => previous?.login === value.login && value.configured ? previous : null)
      if (!value.configured) { onSelectAgent?.(""); setRepo(""); setPinnedCommit(""); setBranch(""); setBranches(null); setDirectory(null); setAnalysis(null) }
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
    const selected = directorySchema.parse(await request(input))
    if (selected.commit !== input.destination || selected.directory !== input.root) throw Error("stale-directory")
    setDirectory(selected)
  }

  async function act(input: Record<string, string>) {
    if (inFlight.current || reading) return
    inFlight.current = true; setBusy(true)
    setAnalysis(null); setAnalysisUnavailable(false)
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
        const only = singleBranchShortcut && value.complete && value.branches.length === 1 ? value.branches[0] : undefined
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
    directory.markers.includes("requirements.txt")
  const pythonReview = autoAnalyzeProject && analysis?.type === "python"
  const connectionActions = <div className="flex flex-wrap gap-2">
    <Button disabled={disabled || !status?.configured} onClick={() => void act({ name: "inspect" })}>{inventory ? "Refresh repositories" : "Load repositories"}</Button>
    {onManageConnection && <Button variant="outline" disabled={disabled} onClick={onManageConnection}>Manage GitHub connection</Button>}
    {onSelectAgent && status?.configured && <a className="underline self-center" href="https://github.com/new" target="_blank" rel="noreferrer">Create private repository</a>}
  </div>
  const repos = inventory?.repositories.filter(item => (!onSelectAgent || item.private) && item.name.toLowerCase().includes(filter.toLowerCase())) ?? []
  function chooseRepository(value: string) {
    setRepo(value); setPinnedCommit(""); setBranches(null); setBranch(""); setDirectory(null)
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
    const { repository, commit: sha } = source
    setRepo(repository); setPinnedCommit(sha); setBranches(null); setBranch(""); setDirectory(null)
    if (sha) void act({ name: "directory", path: repository, destination: sha, root: "" })
    else void act({ name: "branches", path: repository })
  }
  function chooseDirectory(value: string, sha = commit) {
    void act({ name: "directory", path: repo, destination: sha, root: value })
  }

  return <section aria-label="GitHub repository access" className={onboarding ? "space-y-3" : "space-y-3 border-t pt-3"}>
    {(!pythonSourceOnly || !inventory || busy) && <RefreshStatus pageRead pending={reading || (onboarding && busy)}>
      <span>
        <span>{failed ? "GitHub connection unconfirmed" : inventory ? "GitHub connection verified" :
          status?.configured ? "GitHub configured locally · not verified" : status ? "GitHub not connected" :
            reading ? "Reading GitHub status…" : "GitHub status unavailable"}</span>
        {(!onboarding || onSelectAgent) && status?.login && <> · <span>Account: {status.login}</span></>}
      </span>
    </RefreshStatus>}
    {onboarding && !onSelectAgent && !pythonSourceOnly && status?.login && <p className="text-sm">Account: {status.login}</p>}
    {onboarding ? onSelectAgent && !status?.configured ? <>
      {!reading && !failed && status && <a className="underline" href="/github">Connect GitHub</a>}
    </> : pythonSourceOnly && inventory ? null : connectionActions : <>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault()
      if (!disabled && !failed && token.trim()) void act({ name: "connect", content: token.trim() })
    }}>
    <div className="grid gap-1">
      <label htmlFor="github-token" className="text-sm">Fine-grained GitHub token</label>
      <Input id="github-token" type="password" autoComplete="off" value={token} disabled={busy}
        onChange={event => setToken(event.target.value)} />
      <p className="text-xs text-muted-foreground">
        Create a fine-grained token: choose a name, owner and expiry. Select the repositories you need, including your private Agent repository. Set Contents: Read-only (Metadata is read-only by default). Generate, paste above and Connect, then Test connection.
        {" "}<a className="underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create token</a>
      </p>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={disabled || failed || !token.trim()}>Connect</Button>
      <Button type="button" variant="outline" disabled={disabled || failed || !status?.configured} onClick={() => void act({ name: "inspect" })}>Test connection</Button>
      <Button type="button" variant="outline" disabled={disabled || failed || !status?.configured} onClick={() => void act({ name: "disconnect" })}>Disconnect</Button>
    </div>
    </form>
    </>}
    {autoAnalyzeProject && onboarding && !onSelectAgent && status?.configured && <form className="space-y-2" onSubmit={openRepositoryLink}>
      <label className="grid gap-1 text-sm">GitHub repository link
        <Input type="text" inputMode="url" maxLength={210} placeholder="https://github.com/owner/repository"
          value={repositoryLink} disabled={disabled} aria-invalid={linkError} aria-describedby={linkError ? "github-repository-link-error" : undefined}
          onChange={event => { setRepositoryLink(event.target.value); setLinkError(false) }} />
      </label>
      {linkError && <p id="github-repository-link-error" role="status" className="text-sm text-muted-foreground">
        Enter a GitHub repository link or a link to an exact commit under /tree/.
      </p>}
      <Button type="submit" disabled={disabled || !repositoryLink.trim()}>Review repository</Button>
    </form>}
    {(inventory || (autoAnalyzeProject && repo && status?.configured && !onSelectAgent)) &&
      (!onSelectAgent || (status?.configured && !failed)) && <div className="space-y-3">
      {inventory && !onSelectAgent && !pythonSourceOnly && <p className="text-sm">{inventory.repositories.length} accessible repositories{inventory.complete ? "" : " · partial list"}</p>}
      {inventory && <><label className="grid gap-1 text-sm">Filter repositories
        <Input value={filter} disabled={disabled} onChange={event => setFilter(event.target.value)} />
      </label>
      <Select value={repo || null} disabled={disabled || !repos.length} onValueChange={value => chooseRepository(value ?? "")}>
        <SelectTrigger aria-label="Repository" className="w-full"><SelectValue placeholder="Select repository">{repo || (onSelectAgent ? "Select private repository" : "Select repository")}</SelectValue></SelectTrigger>
        <SelectContent>{repos.map(item => <SelectItem key={item.name} value={item.name}>
          {item.name} · {item.private ? "Private" : "Public"}
        </SelectItem>)}</SelectContent>
      </Select></>}
      {onSelectAgent && repos.length === 0 && <p className="text-xs text-muted-foreground">No matching private repositories. Refresh the list after creating one.</p>}
      {!onSelectAgent && repo && !branches && <Button variant="outline" disabled={disabled} onClick={() => void act({ name: "branches", path: repo })}>Load branches</Button>}
      {branches && <>
        <Select value={branch || null} disabled={disabled || !branches.branches.length} onValueChange={value => {
          const name = value ?? ""; setBranch(name); setDirectory(null)
          const sha = branches.branches.find(item => item.name === name)?.commit
          if (sha) chooseDirectory("", sha)
        }}>
          <SelectTrigger aria-label="Branch" className="w-full"><SelectValue placeholder="Select branch">
            {branch}
          </SelectValue></SelectTrigger>
          <SelectContent>{branches.branches.map(item => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
        </Select>
        {!branches.complete && <p className="text-xs text-muted-foreground">Partial branch list.</p>}
      </>}
      {commit && !directory && <Button variant="outline" disabled={disabled} onClick={() => chooseDirectory("")}>Load directory</Button>}
      {directory && <div className="space-y-2">
        <p className="text-sm">Directory: {directory.directory || "/"}{!pythonSourceOnly && <> · <code>{directory.commit.slice(0, 12)}</code></>}</p>
        {!pythonSourceOnly && <p className="text-sm text-muted-foreground">Detected files: {directory.markers.join(", ") || "none"}</p>}
        {onSelectPython && !onSelectNode && !directory.directory && directory.directories.length > 0 &&
          <Button variant="outline" type="button" disabled={disabled} aria-expanded={subdirectories}
            onClick={() => setSubdirectories(open => !open)}>{subdirectories ? "Hide subdirectories" : "Choose subdirectory"}</Button>}
        {(directory.directory || onSelectNode || !onSelectPython || subdirectories) && <>
          {directory.directory && <Button variant="outline" disabled={disabled} onClick={() => chooseDirectory(directory.directory.split("/").slice(0, -1).join("/"))}>Parent directory</Button>}
          <Select disabled={disabled || !directory.directories.length} value={null} onValueChange={value => { if (value) chooseDirectory(value) }}>
            <SelectTrigger aria-label="Project directory" className="w-full"><SelectValue placeholder="Open subdirectory" /></SelectTrigger>
            <SelectContent>{directory.directories.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
          </Select>
        </>}
        {onboarding && <>
          <div className="flex flex-wrap gap-2">
            {onSelectStatic && directory.markers.includes("index.html") && <Button disabled={disabled}
              onClick={() => onSelectStatic({ repository: repo, commit: directory.commit, directory: directory.directory })}>Review static website</Button>}
            {onSelectPython && (!autoAnalyzeProject || analysisUnavailable || directory.markers.includes("requirements.txt")) && <Button disabled={disabled}
              onClick={() => onSelectPython({ repository: repo, commit: directory.commit, directory: directory.directory })}>{onSelectNode ? "Review as Python application" : pythonSourceOnly ? "Review configuration" : "Continue to configuration"}</Button>}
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
          {pythonReview && <p className="text-sm">Python requirements detected. Review the entrypoint and settings before starting.</p>}
          {analysis && !pythonReview && <GitHubProjectReview analysis={analysis} />}
          {analysis?.type === "static" && onSelectNode && !onSelectStatic && <p className="text-sm text-muted-foreground">
            This looks like a static website. Use Static website in Add project to upload the folder or ZIP.
          </p>}
          {analysis?.type === "node" && !analysis.blockers.length && onSelectNode && <Button disabled={disabled}
            onClick={() => onSelectNode({ repository: repo, commit: directory.commit, directory: directory.directory })}>{autoAnalyzeProject ? "Review Node.js setup" : "Continue to application setup"}</Button>}
          {analysis?.type === "node" && analysis.blockers.length === 1 && analysis.blockers[0] === "npm-lockfile-required" &&
            !analysis.locks.length && (analysis.packageManager === "npm" || analysis.declaredManager === null) && onSelectNode && <>
            <p className="text-sm text-muted-foreground">Prepare an npm draft without a lockfile. Resolve and review the lock before staging; no packages will be installed.</p>
            <Button variant="outline" disabled={disabled} onClick={() => onSelectNode({ repository: repo, commit: directory.commit, directory: directory.directory, draftWithoutLock: true })}>Prepare npm draft</Button>
          </>}
        </>}
      </div>}
    </div>}
    {pythonSourceOnly && inventory && <div className="space-y-2 border-t pt-3">
      {!inventory.complete && <p className="text-xs text-muted-foreground">Partial repository list.</p>}
      {connectionActions}
    </div>}
  </section>
}
