import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { changeRequirements, resolveRequirements } from "../actions/node-requirements-actions"
import { loadCandidateSource } from "../actions/node-source-actions"
import { editRequirement, readRequirements, requirementFields, requirementLabels, type RequirementField } from "../node-requirements-draft"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeRequirementsView({ controller: c, dialog = false }: { controller: SelectedNodeController; dialog?: boolean }) {
  const [name, setName] = useState("")
  const [range, setRange] = useState("")
  const [field, setField] = useState<RequirementField>("dependencies")
  const disabled = c.busy || !c.ownerAuthorized
  const loaded = c.editorDirty || (c.sourceOrigin !== "example" && c.sourceOrigin !== "unverified")
  let draft: ReturnType<typeof readRequirements> | null = null
  if (loaded) {
    try { draft = readRequirements(c.manifest, c.lockfile) }
    catch { /* Source editor remains the canonical place to repair malformed JSON. */ }
  }
  const edit = (kind: RequirementField, packageName: string, version: string | null) => {
    try {
      changeRequirements(c, editRequirement(c.manifest, kind, packageName, version))
      c.setError(null)
    } catch (error) {
      c.setError(error instanceof Error ? error.message : "Invalid requirement")
    }
  }
  const content = <>
    {!loaded ? <>
      <p className="text-sm text-muted-foreground">Load project source before editing its requirements.</p>
      <Button variant="outline" disabled={disabled || !c.selected.candidateRelease}
        onClick={() => c.action(() => loadCandidateSource(c))}>Load staged source for editing</Button>
    </> : !draft ? <p className="text-sm text-destructive">Repair package.json in Source before editing requirements.</p> : <>
      <p className="text-xs text-muted-foreground">Changes affect only the source draft. {draft.compatible ? "Manifest and lockfile agree." : "Manifest and lockfile need review."} Resolve a fresh npm lock after editing; versions may change. Stage in Source before installation.</p>
      <ul className="divide-y text-sm" aria-label="Draft requirements">
        {draft.rows.map(row => <li className="grid gap-2 py-2" key={row.field + ":" + row.name}>
          <p className="font-medium break-all">{row.name} · {requirementLabels[row.field]}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label={"Declared version " + row.name + " " + requirementLabels[row.field]} value={row.range}
              disabled={disabled} maxLength={256} onChange={event => edit(row.field, row.name, event.target.value)} />
            <Button variant="outline" disabled={disabled} aria-label={"Remove " + row.name + " " + requirementLabels[row.field]}
              onClick={() => edit(row.field, row.name, null)}>Remove</Button>
          </div>
          <p className="text-xs text-muted-foreground">Current lockfile: {row.locked ?? "not recorded"}</p>
        </li>)}
      </ul>
      <div className="grid gap-2">
        <Input aria-label="Requirement package name" placeholder="Package name" value={name} maxLength={214}
          disabled={disabled} onChange={event => setName(event.target.value)} />
        <Input aria-label="Requirement version range" placeholder="Version or range" value={range} maxLength={256}
          disabled={disabled} onChange={event => setRange(event.target.value)} />
        <Select value={field} disabled={disabled} onValueChange={value => {
          if (value === "dependencies" || value === "devDependencies" || value === "optionalDependencies") setField(value)
        }}>
          <SelectTrigger aria-label="Requirement type"><SelectValue /></SelectTrigger>
          <SelectContent>{requirementFields.map(kind => <SelectItem key={kind} value={kind}>{requirementLabels[kind]}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" disabled={disabled || !name.trim() || !range.trim() || draft.rows.length >= 500}
          onClick={() => {
            if (draft.rows.some(row => row.field === field && row.name === name.trim())) {
              c.setError("Requirement already exists. Edit its version above.")
              return
            }
            edit(field, name.trim(), range.trim())
          }}>Add requirement</Button>
      </div>
      <Button variant="outline" disabled={disabled} onClick={() => c.action(() => resolveRequirements(c))}>
        Resolve npm lock
      </Button>
    </>}
  </>
  if (dialog) return <Dialog>
    <DialogTrigger render={<Button variant="outline" disabled={disabled} />}>Edit draft requirements</DialogTrigger>
    <DialogContent data-testid="node-requirements-editor">
      <DialogHeader>
        <DialogTitle>Edit draft requirements</DialogTitle>
        <DialogDescription>Review package versions and resolve the lockfile before staging.</DialogDescription>
      </DialogHeader>
      <div className="max-h-80 space-y-3 overflow-y-auto">{content}</div>
    </DialogContent>
  </Dialog>
  return <section data-testid="node-requirements-editor" className="w-full space-y-3">
    <h3 className="text-sm font-medium">Edit draft requirements</h3>
    {content}
  </section>
}
