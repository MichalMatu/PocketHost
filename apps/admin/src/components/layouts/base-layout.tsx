"use client"

import * as React from "react"
import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { PageReadContext } from "@/contexts/page-read-context"
import { ThemeCustomizer } from "@/components/theme-customizer"
import { useTheme } from "@/hooks/use-theme"
import { useThemeManager } from "@/hooks/use-theme-manager"
import type { AppearanceTab } from "@/components/mode-toggle"
import { useSidebarConfig } from "@/hooks/use-sidebar-config"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"

interface BaseLayoutProps {
  children: React.ReactNode
  title?: string
  description?: string
  composition?: "standard"
  onRefresh?: () => void
  refreshDisabled?: boolean
  refreshPending?: boolean
}

/** All PocketHost routes share one compact, accessible management shell. */
export function BaseLayout({ children, title, description, composition, onRefresh, refreshDisabled, refreshPending }: BaseLayoutProps) {
  const [pendingReads, setPendingReads] = React.useState(0)
  const registerRead = React.useCallback(() => {
    setPendingReads(count => count + 1)
    let finished = false
    return () => {
      if (finished) return
      finished = true
      setPendingReads(count => count - 1)
    }
  }, [])
  const [themeCustomizerOpen, setThemeCustomizerOpen] = React.useState(false)
  const [customizerTab, setCustomizerTab] = React.useState<AppearanceTab>("theme")
  const [customizerVersion, setCustomizerVersion] = React.useState(0)
  const { config, updateConfig } = useSidebarConfig()
  const { setTheme } = useTheme()
  const { resetTheme, applyRadius, setBrandColorsValues } = useThemeManager()

  const openCustomizer = (tab: AppearanceTab) => {
    setCustomizerTab(tab)
    setThemeCustomizerOpen(true)
  }

  const resetAppearance = () => {
    setTheme("system")
    resetTheme()
    applyRadius("0.5rem")
    setBrandColorsValues({})
    updateConfig({
      variant: "inset",
      collapsible: "offcanvas",
      side: "left",
    })
    setCustomizerTab("theme")
    setThemeCustomizerOpen(false)
    setCustomizerVersion((previous) => previous + 1)
  }

  const sidebar = (
    <AppSidebar
      variant={config.variant}
      collapsible={config.collapsible}
      side={config.side}
    />
  )
  const content = (
    <SidebarInset className={config.side === "right" ?
      "md:peer-data-[variant=inset]:ml-2 md:peer-data-[variant=inset]:mr-0 md:peer-data-[variant=inset]:peer-data-[state=collapsed]:mr-2" : undefined}>
      <SiteHeader
        onCustomize={openCustomizer}
        onResetAppearance={resetAppearance}
        onRefresh={onRefresh}
        refreshDisabled={Boolean(refreshDisabled || refreshPending || pendingReads)}
        refreshPending={Boolean(refreshPending || pendingReads)}
      />
      <div className="flex flex-1 flex-col">
        <div className="@container/main flex flex-1 flex-col gap-2">
          <div className={composition === "standard"
            ? "flex flex-col gap-4 px-4 py-4 md:gap-6 md:py-6 lg:px-6"
            : "flex flex-col gap-3 py-2 md:gap-4 md:py-3"}>
            {title && (
              <div className="sr-only">
                <h1>{title}</h1>
                {description && <p>{description}</p>}
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </SidebarInset>
  )

  return (
    <PageReadContext.Provider value={onRefresh ? registerRead : null}>
    <SidebarProvider
      style={{
        "--sidebar-width": "16rem",
        "--sidebar-width-icon": "3rem",
        "--header-height": "calc(var(--spacing) * 14)",
      } as React.CSSProperties}
      className={config.side === "right" ? "flex-row-reverse" : undefined}
    >
      {sidebar}
      {content}
      <ThemeCustomizer
        key={customizerVersion}
        open={themeCustomizerOpen}
        onOpenChange={setThemeCustomizerOpen}
        activeTab={customizerTab}
        onTabChange={setCustomizerTab}
        onResetAppearance={resetAppearance}
      />
    </SidebarProvider>
    </PageReadContext.Provider>
  )
}
