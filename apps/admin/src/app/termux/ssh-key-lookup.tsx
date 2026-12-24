import { useEffect, useId, useRef, useState } from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SshCopyCommand } from "./ssh-copy-command"

const result = z.object({
  version: z.literal(1),
  keyMode: z.enum(["shared", "managed"]),
  presence: z.enum(["present", "missing", "unverified"]),
}).strict()
type Outcome = z.infer<typeof result>["presence"] | "sign-in" | "changed"
type Props = {
  keyMode: "shared" | "managed"
  disabled?: boolean
  removable: readonly string[]
  onRemove: (fingerprint: string) => Promise<void>
  onAdd: () => void
}

export function SshKeyLookup({ keyMode, disabled, removable, onRemove, onAdd }: Props) {
  const id = useId()
  const [input, setInput] = useState("")
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  const fingerprint = input.trim().match(/(?:^|\s)(SHA256:[A-Za-z0-9+/]{43})(?=\s|$)/)?.[1]
  useEffect(() => () => request.current?.abort(), [])
  const help = 'ssh-keygen -lf "$HOME/.ssh/id_ed25519_pockethost.pub"'
  async function check() {
    if (!fingerprint || busy || disabled) return
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    setBusy(true)
    setOutcome(null)
    try {
      const query = new URLSearchParams({ mode: "ssh-key-check", fingerprint })
      const response = await fetch("/api/v1/termux-admin?" + query, {
        credentials: "same-origin", cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      })
      const next = response.status === 401 ? "sign-in" :
        response.ok ? result.parse(await response.json()) : "unverified"
      if (!controller.signal.aborted) setOutcome(typeof next === "string" ? next :
        next.keyMode === keyMode ? next.presence : "changed")
    } catch {
      if (!controller.signal.aborted) setOutcome("unverified")
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const descriptions: Record<Outcome, string> = {
    present: "Found in the active list. This does not confirm that SSH login succeeds.",
    missing: "Not found in the active list. Use the setup steps to add this computer.",
    unverified: "Could not check the active list. Do not remove or add a key based on this result.",
    "sign-in": "Sign in to PocketHost as the owner before checking a key.",
    changed: "The active list changed. Refresh the page before checking again.",
  }
  return <section aria-label="Check a key" className="space-y-2">
    <h3 className="font-medium">Check an existing key</h3>
    <p>Run this on your computer for the key used in this guide. Paste the output or just the SHA256 fingerprint. For a different key, use its public file instead.</p>
    <SshCopyCommand command={help} label="Copy fingerprint command" />
    <label htmlFor={id}>Public key fingerprint</label>
    <div className="flex flex-wrap gap-2">
      <Input id={id} className="min-w-0 flex-1" maxLength={300} value={input} placeholder="SHA256:…"
        onChange={event => {
          request.current?.abort()
          setInput(event.target.value)
          setOutcome(null)
          setBusy(false)
        }} />
      <Button type="button" variant="outline" disabled={!fingerprint || busy || disabled} onClick={() => void check()}>
        {busy ? "Checking…" : "Check key"}
      </Button>
    </div>
    {outcome && <p role="status">{descriptions[outcome]}</p>}
    {outcome === "missing" && <Button type="button" variant="outline" disabled={disabled || busy} onClick={onAdd}>
      {keyMode === "shared" ? "Show Termux setup" : "Go to Add key"}
    </Button>}
    {outcome === "present" && keyMode === "shared" &&
      <p className="text-muted-foreground">Manage or remove this key in Termux. That list may also be used by other Termux SSH services.</p>}
    {outcome === "present" && keyMode === "managed" && (fingerprint && removable.includes(fingerprint) ?
      <Button type="button" variant="outline" disabled={disabled || busy} onClick={async () => {
        setOutcome(null)
        await onRemove(fingerprint)
      }}>Remove checked key</Button> :
      <p className="text-muted-foreground">The last active key cannot be removed here. Add a replacement first.</p>)}
  </section>
}
