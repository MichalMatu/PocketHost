import { ClipboardCopyButton } from "@/app/clipboard-copy-button"
import { useClipboardToast } from "@/app/use-clipboard-toast"
import { usePageReadPending } from "@/contexts/page-read-context"
import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
type Capabilities = {
  version: number; loginRequired: boolean; transport: string;
  actions: string[]; path: string; headers: Record<string, string>;
}
const example = [
  "curl -fsS -X POST http://127.0.0.1:8787/api/v1/termux-admin \\",
  "  -H 'Content-Type: application/json' \\",
  "  -H 'X-PocketHost-Intent: termux-admin' \\",
  "  -H 'X-PocketHost-Agent-Intent: termux-owner-agent' \\",
  "  --data '{\"action\":\"package-preview\",\"name\":\"install\",\"path\":\"git\"}'",
].join("\n")

export function AgentApiPanel({ refreshToken = 0 }: { refreshToken?: number }) {
  const [capabilities, setCapabilities] = React.useState<Capabilities | null>(null)
  const [error, setError] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  usePageReadPending(loading)
  const copy = useClipboardToast()
  const exampleRef = React.useRef<HTMLPreElement>(null)
  React.useEffect(() => {
    let mounted = true
    void Promise.resolve().then(() => {
      if (mounted) setLoading(true)
    })
    void fetch("/api/v1/termux-admin?mode=agent-capabilities", {
      credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10_000),
    }).then(async response => {
      if (!response.ok) throw new Error("Unavailable")
      return response.json() as Promise<Capabilities>
    }).then(value => {
      if (!mounted) return
      if (value.version !== 1 || typeof value.loginRequired !== "boolean" || !Array.isArray(value.actions) ||
        value.actions.length > 50 || !value.actions.every(action => typeof action === "string"))
        throw new Error("Invalid API")
      setCapabilities(value)
      setError("")
    }).catch(() => { if (mounted) { setCapabilities(null); setError("Agent API contract unavailable. Refresh to retry.") } })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [refreshToken])
  return <Card>
    <CardHeader><CardTitle><h2>Local Agent & AI control API</h2></CardTitle></CardHeader>
    <CardContent className="space-y-4">
    <p className="text-xs text-muted-foreground">Independent Local Agent · GitHub task transport.</p>
    {!capabilities && loading && <ContentLoading label="Reading Agent API capabilities" rows={2} />}
    {capabilities && <div className="space-y-2" aria-busy={loading}>
      <p className="text-sm">API version: {capabilities.version} · Transport: {capabilities.transport}</p>
      {capabilities.loginRequired
        ? <p className="text-sm">Direct HTTP commands require panel authentication. Use the paired Local Agent for host tasks without a browser session.</p>
        : <p className="text-sm">Registered actions: {capabilities.actions.join(", ")}</p>}
    </div>}
    {capabilities && !capabilities.loginRequired && <>
    <p className="text-sm font-medium">Example Local Agent host-command client request (before panel activation)</p>
    <pre ref={exampleRef} className="overflow-auto rounded bg-muted p-3 text-xs">{example}</pre>
    <ClipboardCopyButton label="Copy example" onClick={() => void copy(example, "Example copied.", exampleRef.current)} />
    </>}

    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>
}
