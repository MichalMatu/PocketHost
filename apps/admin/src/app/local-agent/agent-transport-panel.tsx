import * as React from "react"
import { z } from "zod"
import { GitBranch } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"
import { useHostingToast } from "@/app/use-hosting-toast"

const setupSchema = z.object({
  state: z.enum(["not-prepared", "prepared-disabled", "configured", "unverified"]),
  version: z.string().nullable(),
  sourceSha: z.string().regex(/^[a-f0-9]{40}$/).nullable(),
  service: z.enum(["running", "stopped", "unverified"]),
  binding: z.object({
    repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/),
    branch: z.literal("agent-control"), hostId: z.string(), installationId: z.string(),
  }).strict().nullable(),
  legacyBinding: z.object({
    repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/),
    branch: z.literal("agent-control"), hostId: z.string(), installationId: z.string(),
  }).strict().nullable(),
  retention: z.number().int().positive().nullable(),
}).strict()
type Setup = z.infer<typeof setupSchema>

const api = "/api/v1/termux-admin"

export function AgentTransportPanel({ refreshToken, onPaired, copyText }: {
  refreshToken: number; onPaired: () => void; copyText: (text: string) => Promise<void>
}) {
  const [setup, setSetup] = React.useState<Setup | null>(null)
  const [repo, setRepo] = React.useState("")
  const [token, setToken] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(false)
  const notify = useHostingToast()
  const inFlight = React.useRef(false)
  React.useEffect(() => {
    const controller = new AbortController()
    void fetch(api + "?mode=local-agent-setup", {
      method: "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    }).then(async response => {
      if (!response.ok) throw Error("setup-unavailable")
      return setupSchema.parse(await response.json() as unknown)
    }).then(value => {
      if (!controller.signal.aborted && !inFlight.current) { setSetup(value); setError(false) }
    }).catch(() => { if (!controller.signal.aborted && !inFlight.current) setError(true) })
    return () => controller.abort()
  }, [refreshToken])

  async function pair() {
    if (inFlight.current || setup?.state !== "prepared-disabled" || error || !repo) return
    inFlight.current = true
    setBusy(true)
    notify("Verifying repository and preparing Agent")
    try {
      const response = await fetch(api, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
        signal: AbortSignal.timeout(400000),
        body: JSON.stringify({ action: "local-agent-setup", name: "pair", path: repo,
          ...(token.trim() ? { content: token.trim() } : {}) }),
      })
      if (!response.ok) throw Error("setup-unconfirmed")
      const value = setupSchema.parse(await response.json() as unknown)
      if (value.state !== "configured" || value.service !== "running" || value.binding?.repository !== repo)
        throw Error("setup-unconfirmed")
      setSetup(value)
      notify("Agent started. Verify a real task from ChatGPT.", "success")
      onPaired()
    } catch {
      // Read back state after a rejected credential or an uncertain request.
      // Only a positively verified disabled installation permits another attempt.
      try {
        const response = await fetch(api + "?mode=local-agent-setup", {
          method: "GET", credentials: "same-origin", cache: "no-store",
          signal: AbortSignal.timeout(10000),
        })
        if (!response.ok) throw Error("setup-unavailable")
        const value = setupSchema.parse(await response.json() as unknown)
        setSetup(value)
        setError(value.state !== "prepared-disabled")
        if (value.state === "configured") onPaired()
        notify(value.state === "prepared-disabled"
          ? "Setup refused. Check the repository and write token, then retry."
          : "Setup not confirmed. Refresh before any further action.", "warning")
      } catch {
        setError(true)
        notify("Setup not confirmed. Refresh before any further action.", "warning")
      }
    } finally { setToken(""); setBusy(false); inFlight.current = false }
  }
  async function copyPairing() {
    const binding = setup?.binding
    if (!binding || setup?.state !== "configured" || error) return
    const base = ".agent/hosts/" + binding.hostId + "/supervisor/" + binding.installationId
    const text = [
      "Use GitHub Connector to access the private repository " + binding.repository + ".",
      "Branch: agent-control. Exact host: " + binding.hostId + ". Installation: " + binding.installationId + ".",
      "Publish one immutable v1 task with a unique ID and exact target_host_id and target_installation_id in " + base + "/tasks/<id>.json.",
      "First test task JSON: " + JSON.stringify({
        version: 1, id: "pockethost-first-check-" + Date.now(), mode: "commands",
        target_host_id: binding.hostId, target_installation_id: binding.installationId,
        cwd: "/data/data/com.termux/files/home", commands: ["printf pockethost-ready"],
        resources: ["repository:pockethost-acceptance"], command_timeout: 30,
        idle_timeout: 30, task_timeout: 90, memory_limit_mb: 128, output_policy: "summary",
      }),
      "Read the corresponding " + base + "/task-results/<id>.json. Do not replay an unknown or unconfirmed execution.",
    ].join("\n")
    try { await copyText(text); notify("Pairing instructions copied", "success") }
    catch { notify("Copy unavailable in this browser", "warning") }
  }

  return <Card>
    <CardHeader><CardTitle>GitHub transport</CardTitle></CardHeader>
    <CardContent className="space-y-2 text-sm">
      {error && <p role="status" className="text-muted-foreground">Configuration not verified. Refresh before retrying.</p>}
      {setup?.legacyBinding && <p className="text-muted-foreground">
        {setup.state === "configured" ? "Independent development transport: " : "Current development transport: "}
        <a className="underline" href={"https://github.com/" + setup.legacyBinding.repository}
          target="_blank" rel="noreferrer">{setup.legacyBinding.repository}</a>
        {" · "}{setup.legacyBinding.branch}
      </p>}
      {setup?.binding ? <>
        <p className="flex items-center gap-2"><GitBranch className="size-4" aria-hidden="true" />
          <a className={buttonVariants({ variant: "link", className: "underline" })} href={"https://github.com/" + setup.binding.repository}
            target="_blank" rel="noreferrer">{setup.binding.repository}</a></p>
        <p>Task / result branch: <strong>{setup.binding.branch}</strong></p>
        <p>Device: <strong>{setup.binding.hostId}</strong></p>
        {setup.version && <p>Bundled Agent: <strong>{setup.version}</strong> · {setup.service}</p>}
        {setup.retention && <p>Retained full results: <strong>{setup.retention}</strong></p>}
        {setup.state === "configured" && <Button variant="outline" disabled={error} onClick={() => void copyPairing()}>Copy ChatGPT pairing instructions</Button>}
      </> : setup?.state === "prepared-disabled" ? <>
        <p>PocketHost Agent {setup.version} · ready to configure</p>
        <p className="text-muted-foreground">Monitoring and Control remain on the existing transport until pairing succeeds.</p>
        <p className="text-muted-foreground">Select an empty private repository dedicated to task transport. GitHub writers can execute commands as the device owner.</p>
        <GitHubAccountPanel refreshToken={refreshToken} onboarding onSelectAgent={setRepo} autoLoadRepositories />
        <p className="text-xs text-muted-foreground">Create an empty private repository on GitHub (no README), then refresh repositories. Connect GitHub in Settings → Platform if needed.</p>
        <label className="grid gap-1">Repository-scoped write token (if needed)
          <Input type="password" autoComplete="off" disabled={busy || error} value={token} onChange={event => setToken(event.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">Grant Contents: Read and write for this repository only. Leave empty to use the existing account credential.</p>
        <Button disabled={busy || error || !repo} onClick={() => void pair()}>{busy ? "Verifying and starting…" : "Save & Start"}</Button>
      </> : <p>{setup?.state === "not-prepared" ? "Bundled Agent not prepared on this installation." : "Repository configuration not verified."}</p>}
      <p>Publication: <strong>Not checked by panel</strong></p>
    </CardContent>
  </Card>
}
