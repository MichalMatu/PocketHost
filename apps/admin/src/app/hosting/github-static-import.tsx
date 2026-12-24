import { useEffect, useRef, useState } from "react"
import { Link as RouterLink } from "react-router-dom"
import { z } from "zod"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { endpoint, mutate, StaticSiteInputRejected } from "@/app/sites/site-client"
import { verifyCreatedSiteReadback } from "@/app/sites/verify-created-site"

const staticOutputRequired = "This directory has no built index.html. If the project needs a build, choose its generated output directory (such as dist or _site), or import the generated ZIP."

const selectionSchema = z.object({
  repository: z.string().min(3).max(140),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  directory: z.string().max(256),
}).strict()
export type StaticGitHubSelection = z.infer<typeof selectionSchema>
const reviewSchema = z.object({
  selection: selectionSchema,
  files: z.array(z.object({ name: z.string().min(1).max(180), bytes: z.number().int().min(0) }).strict()).min(1).max(100),
  totalBytes: z.number().int().min(1).max(8 * 1024 * 1024),
  excludedCount: z.number().int().min(0).max(600),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
}).strict()

type GitHubStaticTarget =
  | { onCreated: (id: string, notice: string, warning: boolean) => void; update?: never }
  | { onCreated?: never; update: { siteName: string; disabled: boolean; onDeploy: (digest: string) => void } }

export function GitHubStaticImport({ source, onBack, onCreated, update }: GitHubStaticTarget & {
  source: StaticGitHubSelection
  onBack: () => void
}) {
  const { repository, commit, directory } = source
  const [name, setName] = useState(repository.split("/").at(-1)?.slice(0, 60) || "")
  const [review, setReview] = useState<z.infer<typeof reviewSchema> | null>(null)
  const [reviewing, setReviewing] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState("")
  const flight = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return
      setReview(null); setReviewing(true); setError("")
      const response = await fetch("/api/v1/termux-admin", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Pockethost-Intent": "termux-admin" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
        body: JSON.stringify({ action: "github-account", name: "review-static", path: repository, destination: commit, root: directory }),
      })
      if (!response.ok) {
        const refusal = await response.json().catch(() => null)
        if (refusal?.reason === "static-output-required") throw new Error("static-output-required")
        throw Error()
      }
      const next = reviewSchema.parse(await response.json())
      if (next.selection.repository !== repository || next.selection.commit !== commit ||
        next.selection.directory !== directory) throw Error()
      if (!controller.signal.aborted) setReview(next)
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error && cause.message === "static-output-required"
        ? staticOutputRequired : "Could not verify the static files. Choose a directory with a root index.html or retry.")
    }).finally(() => { if (!controller.signal.aborted) setReviewing(false) })
    return () => controller.abort()
  }, [repository, commit, directory, attempt])

  async function deploy() {
    const siteName = name.trim()
    if (!review || reviewing || flight.current || uncertain) return
    if (update) {
      if (!update.disabled) update.onDeploy(review.digest)
      return
    }
    if (!onCreated || siteName.length < 2) return
    flight.current = true; setBusy(true); setError("")
    try {
      const created = await mutate(endpoint + "/import-github", "POST", JSON.stringify({
        name: siteName, repository, commit, directory, digest: review.digest, start: false,
      }), "application/json")
      await verifyCreatedSiteReadback(created, siteName, true, false)
      if (!mounted.current) return
      onCreated(created.id, `Site "${siteName}" imported from GitHub. Review configuration before starting.`, false)
    } catch (cause) {
      if (!mounted.current) return
      if (cause instanceof StaticSiteInputRejected) {
        setReview(null)
        setError("The import was refused. Review the files again and check the site name before retrying.")
      } else {
        setUncertain(true)
        setError("Import result unconfirmed. Check Static websites before importing again.")
      }
    } finally {
      flight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return <section aria-label="Review static GitHub source" className="space-y-4">
    <p className="break-all text-sm">{repository} · <code>{commit.slice(0, 12)}</code> · {directory || "/"}</p>
    <p className="text-sm text-muted-foreground">{update
      ? "These files replace the active release of " + update.siteName + ". No build runs, and the site's running state and public access settings are unchanged."
      : "Only the files below will be served on this local network. No build scripts run and no public link is created."}</p>
    {reviewing && <p role="status">Reading pinned static files…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {review && !uncertain && <>
      {!update && <label className="grid gap-1 text-sm">Site name
        <Input disabled={busy} value={name} onChange={event => setName(event.target.value)} maxLength={60} />
      </label>}
      <div className="rounded-lg border p-3 text-sm">
        <p className="font-medium">Files to serve ({review.files.length})</p>
        <p>{review.totalBytes.toLocaleString()} bytes{review.excludedCount ? ` · ${review.excludedCount} non-web files excluded` : ""}</p>
        <ul className="mt-2 max-h-52 overflow-auto break-all">
          {review.files.map(file => <li key={file.name}>{file.name}</li>)}
        </ul>
      </div>
      <Button disabled={busy || (update ? update.disabled : name.trim().length < 2)} onClick={() => void deploy()}>
        {update ? "Deploy reviewed release" : busy ? "Importing and checking files…" : "Import and configure"}
      </Button>
    </>}
    <div className="flex flex-wrap items-center gap-2">
      {!reviewing && !review && !uncertain && error !== staticOutputRequired && <Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Retry review</Button>}
      {!update && error === staticOutputRequired && <RouterLink className={buttonVariants({ variant: "outline" })} to="/sites/new">Import built website</RouterLink>}
      {update && error === staticOutputRequired && <p className="text-sm text-muted-foreground">Use the existing website's Files tab to import a built ZIP or folder.</p>}
      <Button variant="outline" disabled={busy || update?.disabled} onClick={onBack}>Back to repository</Button>
      {uncertain && <RouterLink className={buttonVariants({ variant: "link" })} to="/sites">Check Static websites</RouterLink>}
    </div>
  </section>
}
