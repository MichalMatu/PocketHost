import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { RefreshStatus } from "@/components/refresh-status"
import { useHostingToast } from "../use-hosting-toast"
import { readRecoverySettings, saveRecoverySettings, type RecoveryKind, type RecoverySettings } from "./hosting-recovery-client"

type Snapshot = { key: string; settings: RecoverySettings | null; failed: boolean }

export function HostingRecoveryPanel({ kind, id, token = "", readable, enabled, refreshVersion, runtimeRevision,
  onBusy, runWrite }: {
  kind: RecoveryKind; id: string; token?: string; readable: boolean; enabled: boolean
  refreshVersion: number; runtimeRevision: string
  onBusy?: (busy: boolean) => void; runWrite?: (job: () => Promise<void>) => void
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [draft, setDraft] = useState<{ key: string; restoreOnBoot: boolean; restartOnCrash: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const flight = useRef(false)
  const notify = useHostingToast("success")
  const key = JSON.stringify([kind, id, token, refreshVersion, runtimeRevision, reload, readable])
  const current = readable && snapshot?.key === key ? snapshot : null
  const settings = current?.settings
  const pending = readable && !current
  const options = draft?.key === key ? draft : settings
  const changed = Boolean(settings && options &&
    (settings.restoreOnBoot !== options.restoreOnBoot || settings.restartOnCrash !== options.restartOnCrash))
  const blocked = !enabled || !settings || saving || !!current?.failed
  useEffect(() => {
    if (!readable) return
    const controller = new AbortController()
    void readRecoverySettings(kind, id, token, undefined, controller.signal).then(settings => {
      if (!controller.signal.aborted) setSnapshot({ key, settings, failed: false })
    }).catch(() => {
      if (!controller.signal.aborted) setSnapshot({ key, settings: null, failed: true })
    })
    return () => controller.abort()
  }, [kind, id, token, readable, key])
  const save = () => {
    if (blocked || !changed || !settings || !options || flight.current) return
    const job = async () => {
      flight.current = true
      setSaving(true)
      onBusy?.(true)
      try {
        const observed = await saveRecoverySettings(kind, id, token, settings, {
          restoreOnBoot: options.restoreOnBoot, restartOnCrash: options.restartOnCrash,
        })
        setSnapshot({ key, settings: observed, failed: false })
        setDraft(null)
        notify("Autostart settings saved.")
      } catch {
        setSnapshot({ key, settings: null, failed: true })
        setDraft(null)
      } finally {
        flight.current = false
        setSaving(false)
        onBusy?.(false)
      }
    }
    if (runWrite) runWrite(job)
    else void job()
  }
  return <WorkspaceCard title="Autostart">
    <p className="text-sm text-muted-foreground">Recover only a previously running application. A manual Stop always takes priority.</p>
    {!readable ? <p className="text-sm text-muted-foreground">Owner access is required.</p> :
      <RefreshStatus pageRead pending={pending} error={current?.failed === true}>
        {pending ? "Reading autostart settings…" : current?.failed ? "Settings unconfirmed. Read again before editing." :
          !settings ? "Available after runtime setup." : settings.desired === "stopped" ? "Stopped by intent. Start or restart manually to allow recovery." :
          settings.pending ? "Recovery outcome unconfirmed. Inspect the runtime." : "Saved target: running."}
      </RefreshStatus>}
    {settings && options && <div className="space-y-3">
      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={options.restoreOnBoot} disabled={blocked}
          onChange={event => setDraft({ key, restoreOnBoot: event.target.checked, restartOnCrash: options.restartOnCrash })} />
        Start after device restart
      </label>
      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={options.restartOnCrash} disabled={blocked}
          onChange={event => setDraft({ key, restoreOnBoot: options.restoreOnBoot, restartOnCrash: event.target.checked })} />
        Restart after application crash
      </label>
      <Button disabled={blocked || !changed} onClick={save}>Save autostart settings</Button>
      {settings.attempts > 0 && <p className="text-xs text-muted-foreground">Automatic recovery attempts: {settings.attempts}.</p>}
    </div>}
    {current?.failed && <Button variant="outline" disabled={!enabled || saving} onClick={() => setReload(value => value + 1)}>Read settings again</Button>}
  </WorkspaceCard>
}
