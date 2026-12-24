import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import { AppSidebar } from "@/components/app-sidebar"
import { CommandSearch } from "@/components/command-search"
import { SidebarProvider } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"

afterEach(cleanup)

it.each(["local", "remote"] as const)("keeps native sidebar and search aligned on %s entry", async entry => {
  const local = entry === "local"
  const status = { state: "configured", entry, username: "fixture", authenticated: true, localControl: local, loginRequired: true } as const
  const auth = { status, refresh: async () => status }
  const sidebar = render(<PanelAuthContext.Provider value={auth}>
    <MemoryRouter initialEntries={["/dashboard"]}>
      <TooltipProvider><SidebarProvider><AppSidebar /></SidebarProvider></TooltipProvider>
    </MemoryRouter>
  </PanelAuthContext.Provider>)

  const links = Array.from(sidebar.container.querySelectorAll("a[href]"), link => link.getAttribute("href"))
  const protectedLinks = ["/dashboard", "/sites", "/projects", "/projects?runtime=python"]
  const managementLinks = ["/security", "/hosting/new", "/services/cloudflare", "/github", "/local-agent", "/shizuku", "/packages"]
  expect(links).toEqual(expect.arrayContaining(protectedLinks))
  expect(links).toEqual(expect.arrayContaining(managementLinks))
  sidebar.unmount()

  render(<PanelAuthContext.Provider value={auth}>
    <MemoryRouter><CommandSearch open onOpenChange={vi.fn()} /></MemoryRouter>
  </PanelAuthContext.Provider>)
  expect(await screen.findByText("Python applications")).toBeTruthy()
  for (const title of ["Dashboard", "Static websites", "Node.js applications"]) {
    expect(screen.getByText(title)).toBeTruthy()
  }
  for (const title of ["Security", "Add project", "Services", "GitHub", "Local Agent", "Android", "Termux"]) {
    expect(screen.getByText(title)).toBeTruthy()
  }
})
