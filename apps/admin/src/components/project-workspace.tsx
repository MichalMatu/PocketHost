import type { ComponentProps, ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { workspaceListClass, workspaceTriggerClass } from "@/components/workspace-navigation"
import { pageActionClass } from "@/components/layouts/standard-page-layout"

export function ProjectWorkspace({ tabs, label, value, defaultValue, onTab, disabled, summary, children }: {
  tabs: readonly (readonly [string, string])[]
  label: string
  value?: string
  defaultValue?: string
  onTab: (value: string) => void
  disabled?: boolean
  summary: ReactNode
  children: ReactNode
}) {
  return <Tabs value={value} defaultValue={defaultValue} onValueChange={value => onTab(String(value))}
    className="gap-4 md:gap-6" data-project-workspace="">
    {summary}
    <TabsList aria-label={label} className={workspaceListClass}>
      {tabs.map(([key, title]) => <TabsTrigger key={key} value={key} disabled={disabled}
        className={workspaceTriggerClass}>{title}</TabsTrigger>)}
    </TabsList>
    {children}
  </Tabs>
}

/** Match the workspace shell spacing between every peer card. */
export function ProjectWorkspacePanel(props: Omit<ComponentProps<typeof TabsContent>, "className">) {
  return <TabsContent {...props} className="space-y-4 md:space-y-6" />
}

export function ProjectBack({ label, onBack, disabled }: {
  label: string
  onBack: () => void
  disabled?: boolean
}) {
  return <Button variant="outline" className={pageActionClass} disabled={disabled} onClick={onBack}>
    <ArrowLeft aria-hidden="true" />{label}
  </Button>
}

export function WorkspaceCard({ title, description, action, children }: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return <Card>
    <CardHeader>
      <CardTitle><h2>{title}</h2></CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
      {action && <CardAction>{action}</CardAction>}
    </CardHeader>
    <CardContent className="space-y-4">{children}</CardContent>
  </Card>
}
