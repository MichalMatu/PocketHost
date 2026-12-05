import * as React from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { workspaceListClass, workspaceTriggerClass } from "@/components/workspace-navigation"
import { CodeTextarea } from "@/components/project-code-textarea"
import type { StarterFile, StarterFilename, StarterKind } from "./site-starter"

export function SiteStarterEditor({ kind, files, onKind, onEdit, disabled }: {
  kind: StarterKind
  files: readonly StarterFile[]
  onKind: (kind: StarterKind) => void
  onEdit: (name: StarterFilename, content: string) => void
  disabled: boolean
}) {
  const [selected, setSelected] = React.useState<StarterFilename>("index.html")
  const active = files.some(file => file.name === selected) ? selected : "index.html"

  return <div className="space-y-2">
    <div className="space-y-1">
      <label htmlFor="site-starter-kind" className="text-sm font-medium">Template</label>
      <select id="site-starter-kind" className="w-full rounded-md border bg-background p-2 text-sm"
        disabled={disabled} value={kind}
        onChange={event => {
          const next = event.currentTarget.value
          if (next === "html" || next === "html-css" || next === "html-css-js") {
            onKind(next)
            setSelected("index.html")
          }
        }}>
        <option value="html">HTML</option>
        <option value="html-css">HTML + CSS</option>
        <option value="html-css-js">HTML + CSS + JavaScript</option>
      </select>
    </div>
    <Tabs value={active} onValueChange={value => {
      const file = files.find(item => item.name === value)
      if (file) setSelected(file.name)
    }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList aria-label="Template files" className={cn(workspaceListClass, "w-auto")}>
          {files.map(file => <TabsTrigger key={file.name} value={file.name}
            disabled={disabled} className={workspaceTriggerClass}>{file.name}</TabsTrigger>)}
        </TabsList>
        <Button type="button" variant="outline" size="sm" disabled={disabled}
          onClick={() => onKind(kind)}>Reset template</Button>
      </div>
      {files.map(file => <TabsContent key={file.name} value={file.name}>
        <CodeTextarea id={"starter-" + file.name} aria-label={file.name} rows={12}
          spellCheck={false} disabled={disabled} value={file.content}
          onChange={event => onEdit(file.name, event.currentTarget.value)} />
      </TabsContent>)}
    </Tabs>
    <p className="text-xs text-muted-foreground">UTF-8 · 32 KiB per file. Changing or resetting the template replaces its code.</p>
  </div>
}
