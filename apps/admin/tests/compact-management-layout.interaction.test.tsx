import * as React from "react"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"

const sidebarState = vi.hoisted(() => ({ side: "left" as "left" | "right" }))

vi.mock("@/components/app-sidebar", () => ({
  AppSidebar: () => <nav aria-label="Sidebar">Navigation</nav>,
}))
vi.mock("@/components/site-header", () => ({
  SiteHeader: ({ refreshPending, refreshDisabled }: { refreshPending?: boolean; refreshDisabled?: boolean }) => <header aria-busy={Boolean(refreshPending)}>Toolbar<button disabled={refreshDisabled}>Refresh</button></header>,
}))
vi.mock("@/components/site-footer", () => ({
  SiteFooter: () => <footer>Footer</footer>,
}))
vi.mock("@/components/theme-customizer", () => ({
  ThemeCustomizer: () => null,
}))
vi.mock("@/components/ui/sidebar", () => ({
  SidebarProvider: ({ children, className }: { children: React.ReactNode; className?: string }) => <div data-testid="sidebar-provider" className={className}>{children}</div>,
  SidebarInset: ({ children, className }: { children: React.ReactNode; className?: string }) => <main className={className}>{children}</main>,
}))
vi.mock("@/hooks/use-sidebar-config", () => ({
  useSidebarConfig: () => ({
    config: { side: sidebarState.side, variant: "inset", collapsible: "offcanvas" },
    updateConfig: vi.fn(),
  }),
}))
vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ setTheme: vi.fn() }),
}))
vi.mock("@/hooks/use-theme-manager", () => ({
  useThemeManager: () => ({
    resetTheme: vi.fn(),
    applyRadius: vi.fn(),
    setBrandColorsValues: vi.fn(),
  }),
}))

import { BaseLayout } from "@/components/layouts/base-layout"
import { usePageReadPending, usePageReadRegistration } from "@/contexts/page-read-context"
import { RefreshStatus } from "@/components/refresh-status"

// Every owner-facing management page uses the compact shell, not a repeated
// marketing-style heading. Added management routes must join this regression.
const managementRoutes = [
  ["/dashboard", "Dashboard"],
  ["/observability", "Monitoring"],
  ["/host", "Host overview"],
  ["/shizuku", "Android & Shizuku"],
  ["/phone-settings", "Phone Settings"],
  ["/packages", "Packages & Software"],
  ["/files", "File Manager"],
  ["/services/runit", "Runit services"],
  ["/services/autostart", "Service autostart"],
  ["/terminal", "Terminal"],
  ["/backups", "Backups & Recovery"],
  ["/sites", "Hosted sites"],
  ["/projects", "Projects"],
  ["/agents", "Agents & API"],
  ["/runtime-logs", "Project logs"],
  ["/settings/network", "Network access"],
  ["/settings/appearance", "Appearance"],
  ["/managed-projects", "Managed projects"],
] as const

afterEach(() => {
  cleanup()
  sidebarState.side = "left"
})

function show(path: string, title: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <BaseLayout title={title} description="Descriptive subtitle">
        <div data-testid="page-content">Working controls</div>
      </BaseLayout>
    </MemoryRouter>,
  )
}

describe("PocketHost global heading density", () => {
  it("removes all repeated management-page hero headers without losing accessible page names", () => {
    for (const [path, title] of managementRoutes) {
      const rendered = show(path, title)
      const h1 = rendered.container.querySelector("h1")
      expect(h1?.textContent, path).toBe(title)
      expect(h1?.parentElement?.classList.contains("sr-only"), path).toBe(true)
      expect(h1?.parentElement?.textContent, path).toContain("Descriptive subtitle")
      expect(rendered.container.querySelector(".text-2xl"), path).toBeNull()
      expect(rendered.queryByText("Footer"), path).toBeNull()
      expect(rendered.container.querySelector('[data-testid="page-content"]')?.textContent).toBe("Working controls")
      expect(Array.from(rendered.container.querySelectorAll("div")).some(element =>
        element.classList.contains("py-2") && element.classList.contains("md:py-3"),
      ), path).toBe(true)
      rendered.unmount()
    }
  })

  it("uses the same compact pattern when the sidebar moves to the right", () => {
    sidebarState.side = "right"
    const rendered = show("/shizuku", "Android & Shizuku")
    expect(rendered.container.querySelector("h1")?.parentElement?.classList.contains("sr-only")).toBe(true)
    expect(rendered.container.querySelector(".text-2xl")).toBeNull()
    expect(rendered.container.querySelector('[data-testid="page-content"]')).not.toBeNull()
    const provider = rendered.getByTestId("sidebar-provider")
    expect(provider.classList.contains("flex-row-reverse")).toBe(true)
    expect(provider.firstElementChild?.tagName).toBe("NAV")
    expect(provider.querySelector("main")?.classList.contains("md:peer-data-[variant=inset]:mr-0")).toBe(true)
  })

  it("automatically keeps newly added PocketHost routes compact", () => {
    const rendered = show("/future-pocket-host-screen", "New management module")
    const h1 = rendered.container.querySelector("h1")
    expect(h1?.parentElement?.classList.contains("sr-only")).toBe(true)
    expect(rendered.container.querySelector(".text-2xl")).toBeNull()
  })

  it("does not restore legacy layout styling for retired demo URLs", () => {
    const rendered = show("/examples/dashboard", "Retired example")
    expect(rendered.container.querySelector("h1")?.parentElement?.classList.contains("sr-only")).toBe(true)
    expect(rendered.container.querySelector(".text-2xl")).toBeNull()
    expect(rendered.queryByText("Footer")).toBeNull()
    rendered.unmount()
  })
})

function ReadProbe({ pending }: { pending: boolean }) {
  usePageReadPending(pending)
  return null
}

function CleanupProbe({ active }: { active: boolean }) {
  const register = usePageReadRegistration()
  React.useEffect(() => {
    if (!active) return
    const finish = register?.()
    return () => { finish?.(); finish?.() }
  }, [active, register])
  return null
}

it("keeps the shared indicator active until every foreground read finishes", () => {
  const view = (first: boolean, second: boolean, parent: boolean, mounted: boolean) =>
    <MemoryRouter><BaseLayout title="Reads" onRefresh={() => {}} refreshPending={parent}>
      <RefreshStatus pageRead pending={first}>Inventory</RefreshStatus>
      {mounted && <ReadProbe pending={second} />}
      <CleanupProbe active={mounted} />
      <RefreshStatus pending>Local operation</RefreshStatus>
    </BaseLayout></MemoryRouter>
  const rendered = render(view(true, true, false, true))
  const header = rendered.getByRole("banner")
  const refresh = rendered.getByRole("button", { name: "Refresh" }) as HTMLButtonElement
  expect(header.getAttribute("aria-busy")).toBe("true")
  expect(refresh.disabled).toBe(true)
  expect(rendered.getByText("Inventory").querySelector("svg")).toBeNull()
  expect(rendered.getByText("Local operation").querySelector("svg")).not.toBeNull()
  rendered.rerender(view(false, true, false, true))
  expect(header.getAttribute("aria-busy")).toBe("true")
  rendered.rerender(view(false, false, true, false))
  expect(header.getAttribute("aria-busy")).toBe("true")
  rendered.rerender(view(false, false, false, false))
  expect(header.getAttribute("aria-busy")).toBe("false")
  expect(refresh.disabled).toBe(false)
  expect(rendered.getByRole("button", { name: "Refresh" })).toBe(refresh)
  rendered.rerender(view(true, false, false, false))
  expect(header.getAttribute("aria-busy")).toBe("true")
  rendered.rerender(view(false, false, false, false))
  expect(header.getAttribute("aria-busy")).toBe("false")
})
