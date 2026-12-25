import { ClipboardCopyButton } from "@/app/clipboard-copy-button"
import { useClipboardToast } from "@/app/use-clipboard-toast"
import * as React from "react"
import { z } from "zod"
import { GitBranch } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"
import { useHostingToast } from "@/app/use-hosting-toast"

const bindingSchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/),
  branch: z.literal("agent-control"), hostId: z.string(), installationId: z.string(),
}).strict()

const setupSchema = z.object({
  state: z.enum(["not-prepared", "prepared-disabled", "configured", "unverified"]),
  version: z.string().nullable(),
  sourceSha: z.string().regex(/^[a-f0-9]{40}$/).nullable(),
  service: z.enum(["running", "stopped", "unverified"]),
  binding: bindingSchema.nullable(),
  legacyBinding: bindingSchema.nullable(),
  retention: z.number().int().positive().nullable(),
}).strict()
type Setup = z.infer<typeof setupSchema>

const api = "/api/v1/termux-admin"

export function AgentTransportPanel({ refreshToken, onPaired, onPrepared, localControlsOnly = false }: {
  localControlsOnly?: boolean;
  refreshToken: number; onPaired: () => void; onPrepared: (prepared: boolean) => void
}) {
  const [setup, setSetup] = React.useState<Setup | null>(null)
  const [repo, setRepo] = React.useState("")
  const [token, setToken] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(false)
  const notify = useHostingToast()
  const copy = useClipboardToast()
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
      if (!controller.signal.aborted && !inFlight.current) { setSetup(value); setError(false); onPrepared(!localControlsOnly && value.state === "prepared-disabled" && value.service === "stopped" && !value.legacyBinding) }
    }).catch(() => { if (!controller.signal.aborted && !inFlight.current) { setError(true); onPrepared(false) } })
    return () => controller.abort()
  }, [refreshToken, onPrepared, localControlsOnly])

  async function pair() {
    if (localControlsOnly || inFlight.current || setup?.state !== "prepared-disabled" || error || !repo) return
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
      onPrepared(false)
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
        onPrepared(value.state === "prepared-disabled" && value.service === "stopped" && !value.legacyBinding)
        setError(value.state !== "prepared-disabled")
        if (value.state === "configured") onPaired()
        notify(value.state === "prepared-disabled"
          ? "Setup refused. Check the repository and write token, then retry."
          : "Setup not confirmed. Refresh before any further action.", "warning")
      } catch {
        onPrepared(false)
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
      "You are paired with a PocketHost Local Agent. Use the GitHub Connector to access the private repository " + binding.repository + ".",
      "Branch: agent-control. Exact host: " + binding.hostId + ". Installation: " + binding.installationId + ".",
      "Publish one immutable v1 task with a unique ID and exact target_host_id and target_installation_id in " + base + "/tasks/<id>.json.",
      "First test task JSON: " + JSON.stringify({
        version: 1, id: "pockethost-first-check-" + Date.now(), mode: "commands",
        target_host_id: binding.hostId, target_installation_id: binding.installationId,
        cwd: "/data/data/com.termux/files/home", commands: ["printf pockethost-ready"],
        resources: ["repository:pockethost-acceptance"], command_timeout: 30,
        idle_timeout: 30, task_timeout: 120, memory_limit_mb: 128, output_policy: "summary",
      }),
      "Read the corresponding " + base + "/task-results/<id>.json. Verify status done and exit_code 0 before reporting success. One writer at a time; task_timeout must exceed command_timeout by at least 60 seconds. Do not replay an unknown or unconfirmed execution.",
    ].join("\n")
    await copy(text, "Pairing instructions copied.")
  }

  return <Card>
    <CardHeader><CardTitle>Local Agent setup</CardTitle></CardHeader>
    <CardContent className="space-y-2 text-sm">
      {localControlsOnly && <p className="text-muted-foreground">Pair the device on the local panel.</p>}
      {error && <p role="status" className="text-muted-foreground">Configuration not verified. Refresh before retrying.</p>}
      {setup?.legacyBinding && <p className="text-muted-foreground">
        {setup.state === "configured" ? "Independent development transport: " : "Current development transport: "}
        <a className="underline" href={"https://github.com/" + setup.legacyBinding.repository}
          target="_blank" rel="noreferrer">{setup.legacyBinding.repository}</a>
        {" · "}{setup.legacyBinding.branch}
      </p>}
      {localControlsOnly && setup ? <>
        <p>Bundled Agent: <strong>{setup.version ?? "Unknown"}</strong> · {setup.service}</p>
        <p>Setup: <strong>{setup.state === "configured" ? "Configured" : setup.state === "prepared-disabled" ? "Ready to configure" : setup.state === "not-prepared" ? "Not prepared" : "Unverified"}</strong></p>
        {setup.retention && <p>Retained full results: <strong>{setup.retention}</strong></p>}
      </> : setup?.binding ? <>
        <p className="flex items-center gap-2"><GitBranch className="size-4" aria-hidden="true" />
          <a className={buttonVariants({ variant: "link", className: "underline" })} href={"https://github.com/" + setup.binding.repository}
            target="_blank" rel="noreferrer">{setup.binding.repository}</a></p>
        <p>Branch: <strong>{setup.binding.branch}</strong> · Device: <strong>{setup.binding.hostId}</strong></p>
        {setup.version && <p>Bundled Agent: <strong>{setup.version}</strong> · {setup.service}</p>}
        {setup.retention && <p>Retained full results: <strong>{setup.retention}</strong></p>}
        {!localControlsOnly && setup.state === "configured" && <p className="text-muted-foreground">Pairing prompt for your AI: paste it into the AI chat so it knows how to publish tasks to this Local Agent and read results.</p>}
        {!localControlsOnly && setup.state === "configured" && <ClipboardCopyButton label="Copy AI pairing prompt" disabled={error} onClick={() => void copyPairing()} />}
      </> : setup?.state === "prepared-disabled" && !localControlsOnly ? <>
        <p>PocketHost Agent {setup.version} · ready to configure</p>
        <p className="text-muted-foreground">Use a new empty private repository (no README, license or .gitignore). GitHub writers can execute commands on this device.</p>
        <GitHubAccountPanel refreshToken={refreshToken} onboarding onSelectAgent={setRepo} />
        {repo && <>
        <label className="grid gap-1">Write token (optional)
          <Input type="password" autoComplete="off" disabled={busy || error} value={token} onChange={event => setToken(event.target.value)} />
        </label>
        <p className="text-sm">Step: <a className="font-semibold underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create write token on GitHub</a></p>
        <p className="text-xs text-muted-foreground">Create a fine-grained token for this repository only. Grant Contents: Read and write; leave Metadata read-only. Paste it above, or leave empty if the existing credential has write access.</p>
        <Button disabled={busy || error || !repo} onClick={() => void pair()}>{busy ? "Verifying and starting…" : "Save & Start"}</Button>
        </>}
      </> : <p>{setup?.state === "not-prepared" ? "Bundled Agent not prepared on this installation." : "Repository configuration not verified."}</p>}
    </CardContent>
  </Card>
}
