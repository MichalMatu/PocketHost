"use client"

import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { settingsWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useTheme } from "@/hooks/use-theme"

const themes = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const

export default function AppearanceSettings() {
  const { theme, setTheme } = useTheme()

  return (
    <StandardPageLayout title="Appearance">
    <WorkspaceNavigation label="Settings sections" items={settingsWorkspaceItems} active="/settings/appearance" />
      <Card role="region" aria-labelledby="appearance-theme">
        <CardHeader>
          <CardTitle><h2 id="appearance-theme">Color theme</h2></CardTitle>
          <CardDescription>Changes apply immediately and are saved in this browser.</CardDescription>
        </CardHeader>
        <CardContent>
          <div role="group" aria-label="Color theme" className="flex flex-wrap gap-2">
            {themes.map(option => (
              <Button key={option.value} type="button" className={pageActionClass}
                variant={theme === option.value ? "default" : "outline"}
                aria-pressed={theme === option.value}
                onClick={() => setTheme(option.value)}>
                {option.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
    </StandardPageLayout>
  )
}
