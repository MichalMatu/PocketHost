import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { parseNodeRuntimeConfig } from "../../../../../../src/shared/node-runtime-config"
import { changeRequirements } from "../actions/node-requirements-actions"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function editRuntimeConfig(manifest: string, environment: Record<string, string>, persistentData: boolean) {
  const pkg = JSON.parse(manifest)
  parseNodeRuntimeConfig(pkg)
  const updated = { ...pkg, pockethostRuntime: { environment, persistentData } }
  parseNodeRuntimeConfig(updated)
  return JSON.stringify(updated, null, 2)
}

export function NodeRuntimeConfigView({ controller: c, dialog = false }: { controller: SelectedNodeController; dialog?: boolean }) {
  const [name, setName] = useState("")
  const [value, setValue] = useState("")
  const disabled = c.busy || !c.ownerAuthorized
  const loaded = c.editorDirty || (c.sourceOrigin !== "example" && c.sourceOrigin !== "unverified")
  let config: ReturnType<typeof parseNodeRuntimeConfig> | null = null
  if (loaded) {
    try { config = parseNodeRuntimeConfig(JSON.parse(c.manifest)) }
    catch { /* The raw source editor can repair malformed settings. */ }
  }
  const update = (environment: Record<string, string>, persistentData: boolean) => {
    try {
      changeRequirements(c, editRuntimeConfig(c.manifest, environment, persistentData))
      c.setError(null)
      return true
    } catch (error) {
      c.setError(error instanceof Error ? error.message : "Invalid runtime settings")
      return false
    }
  }
  const content = <>
    {!loaded ? <p className="mt-2 text-sm text-muted-foreground">Load or edit project source before configuring runtime settings.</p> :
      !config ? <p className="mt-2 text-sm text-destructive">Repair runtime settings in package.json before editing.</p> : <div className="mt-3 space-y-3">
        <p className="text-xs text-muted-foreground">Non-secret APP_ settings become part of the staged source. Never enter passwords, tokens or other secrets. Changes require staging and a new deployment.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={config.persistentData} disabled={disabled}
            onChange={event => update(config!.environment, event.target.checked)} />
          Use private persistent data directory
        </label>
        <p className="text-xs text-muted-foreground">Prepare storage in Data first. Application code must use POCKETHOST_DATA_DIR for persistent files.</p>
        <ul className="space-y-2" aria-label="Application environment settings">
          {Object.entries(config.environment).map(([key, current]) => <li key={key} className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 flex-1 gap-1 text-sm">{key}
              <Input aria-label={key} value={current} maxLength={256} disabled={disabled}
                onChange={event => update({ ...config!.environment, [key]: event.target.value }, config!.persistentData)} />
            </label>
            <Button variant="outline" disabled={disabled} aria-label={"Remove " + key} onClick={() => {
              const next = { ...config!.environment }
              delete next[key]
              update(next, config!.persistentData)
            }}>Remove</Button>
          </li>)}
        </ul>
        <div className="grid gap-2">
          <Input aria-label="Environment setting name" placeholder="APP_LABEL" value={name} maxLength={64} disabled={disabled}
            onChange={event => setName(event.target.value)} />
          <Input aria-label="Non-secret setting value" placeholder="Value" value={value} maxLength={256} disabled={disabled}
            onChange={event => setValue(event.target.value)} />
          <Button variant="outline" disabled={disabled || !name.trim() || Object.keys(config.environment).length >= 16} onClick={() => {
            if (Object.hasOwn(config!.environment, name)) { c.setError("Setting already exists."); return }
            if (update({ ...config!.environment, [name]: value }, config!.persistentData)) { setName(""); setValue("") }
          }}>Add setting</Button>
        </div>
      </div>}
  </>
  if (dialog) return <Dialog>
    <DialogTrigger render={<Button variant="outline" disabled={disabled} />}>Edit runtime settings</DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Edit runtime settings</DialogTitle>
        <DialogDescription>Settings belong to the source draft, not the running application.</DialogDescription>
      </DialogHeader>
      <div className="max-h-80 space-y-3 overflow-y-auto">{content}</div>
    </DialogContent>
  </Dialog>
  return <details className="rounded-lg border p-3" data-testid="node-runtime-config">
    <summary className="cursor-pointer text-sm font-medium">Application runtime settings</summary>
    {content}
  </details>
}
