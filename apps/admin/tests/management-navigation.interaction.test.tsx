import * as React from "react"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { createMemoryRouter, MemoryRouter, RouterProvider, useLocation } from "react-router-dom"
import { expect, it, vi } from "vitest"
import { navGroups } from "@/config/navigation"
import { routes } from "@/config/routes"
import { CommandSearch } from "@/components/command-search"
import { NavMain } from "@/components/nav-main"
import { SidebarProvider } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ServiceNavigation } from "@/app/services/service-navigation"

it("keeps product search and sidebar synchronized with every active management route", async () => {
  const active = navGroups.flatMap(group => group.items)
  const allRoutes = routes.flatMap(route => [route, ...(route.children ?? [])])
  const paths = active.map(item => item.url)
  expect(new Set(paths).size).toBe(paths.length)
  // Local Agent is a dedicated menu item; guard uniqueness and route coverage
  // instead of a brittle fixed count when legitimate product pages are added.
  expect(active.length).toBe(11)
  expect(paths.filter(path => path === "/security")).toHaveLength(1)
  expect(paths.indexOf("/github") + 1).toBe(paths.indexOf("/local-agent"))
  expect(navGroups.map(group => group.label)).toEqual(["Overview", "Hosting", "Management"])
  expect(paths).not.toContain("/agents")
  expect(paths).not.toContain("/observability")
  expect(paths).not.toContain("/services/runit")
  expect(paths).not.toContain("/termux/diagnostics")
  expect(allRoutes.some(route => route.path === "/agents")).toBe(true)
  for (const obsolete of ["/settings/appearance", "/settings/network"]) {
    expect(paths).not.toContain(obsolete)
    expect(allRoutes.some(route => route.path === obsolete)).toBe(false)
  }
  for (const path of ["/settings/platform", "/security/network"]) {
    expect(paths).not.toContain(path)
    expect(allRoutes.some(route => route.path === path)).toBe(true)
  }
  for (const path of ["/files", "/terminal", "/backups"]) {
    expect(paths).not.toContain(path)
    expect(allRoutes.some(route => route.path === path)).toBe(true)
  }
  expect(paths).not.toContain("/phone-settings")
  expect(allRoutes.some(route => route.path === "/phone-settings")).toBe(true)
  expect(active.filter(item => item.url === "/local-agent")).toHaveLength(1)
  expect(paths).not.toContain("/services")
  expect(navGroups.some(group => /examples|framework/i.test(group.label))).toBe(false)
  for (const path of paths) {
    expect(path.startsWith("/")).toBe(true)
    expect(allRoutes.some(route => route.path === path.split("?")[0]), path).toBe(true)
  }
  for (const retired of [
    "/services", "/examples/dashboard", "/dashboard-2", "/landing", "/mail", "/tasks", "/chat",
    "/calendar", "/users", "/faqs", "/pricing", "/auth/sign-in", "/auth/sign-up",
    "/settings/user", "/settings/account", "/settings/billing",
    "/settings/notifications", "/settings/connections", "/errors/unauthorized",
    "/errors/forbidden", "/errors/under-maintenance",
  ]) {
    expect(allRoutes.some(route => route.path === retired), retired).toBe(false)
  }
  expect(allRoutes.some(route => route.path === "*")).toBe(true)
  const onOpenChange = vi.fn()
  render(<MemoryRouter><CommandSearch open onOpenChange={onOpenChange} /></MemoryRouter>)
  expect(await screen.findByText("Termux")).toBeTruthy()
  expect(screen.queryByText("File Manager")).toBeNull()
  expect(screen.queryByText("Settings")).toBeNull()
  expect(screen.getByText("Security")).toBeTruthy()
  expect(screen.getByText("GitHub")).toBeTruthy()
  expect(screen.getByText("Android")).toBeTruthy()
  expect(screen.queryByText("Host inventory")).toBeNull()
  expect(paths).not.toContain("/host")
  expect(navGroups.find(group => group.label === "Hosting")?.items.map(item => item.url)).toEqual([
    "/hosting/new", "/sites", "/projects", "/projects?runtime=python",
  ])
  expect(screen.getByText("Add project")).toBeTruthy()
  expect(screen.getByText("Python applications")).toBeTruthy()
  expect(paths).not.toContain("/hosting")
  expect(allRoutes.some(route => route.path === "/hosting")).toBe(true)
  expect(paths).not.toContain("/deployments")
  expect(screen.queryByText("Deployments")).toBeNull()
  expect(allRoutes.some(route => route.path === "/deployments")).toBe(true)
  expect(screen.queryByText("Project logs")).toBeNull()
  expect(screen.queryByText("Add website")).toBeNull()
  expect(screen.queryByText("Add application")).toBeNull()
  expect(allRoutes.some(route => route.path === "/runtime-logs")).toBe(true)
  expect(allRoutes.some(route => route.path === "/projects/:id")).toBe(true)
  expect(allRoutes.some(route => route.path === "/sites/new")).toBe(true)
  expect(allRoutes.some(route => route.path === "/sites/:id")).toBe(true)
  expect(screen.queryByText("Dashboard 2")).toBeNull()
  expect(screen.queryByText("Sign In 1")).toBeNull()
})


it("keeps exactly one sidebar section active across workspace navigation and history", async () => {
  function Workspace() {
    const { pathname } = useLocation()
    return <TooltipProvider><SidebarProvider>
      <nav aria-label="Sidebar">
        {navGroups.map(group => <NavMain key={group.label} label={group.label} items={group.items} />)}
      </nav>
      {pathname.startsWith("/services/") && <ServiceNavigation active={pathname} />}
    </SidebarProvider></TooltipProvider>
  }
  const router = createMemoryRouter([{ path: "*", element: <Workspace /> }], { initialEntries: ["/services/cloudflare"] })
  render(<RouterProvider router={router} />)
  const sidebar = screen.getByRole("navigation", { name: "Sidebar" })
  function expectActive(name: string) {
    const active = Array.from(sidebar.querySelectorAll("a[aria-current='page']"))
    expect(active).toHaveLength(1)
    expect(active[0].textContent?.trim()).toBe(name)
    expect(Array.from(sidebar.querySelectorAll("a[data-active]"))).toEqual(active)
  }
  expectActive("Services")
  for (const name of ["SSH", "Mosquitto MQTT", "Cloudflare Tunnel"]) {
    fireEvent.click(within(screen.getByRole("navigation", { name: "Service sections" })).getByRole("link", { name }))
    expectActive("Services")
  }
  await act(async () => { await router.navigate(-1) })
  expect(router.state.location.pathname).toBe("/services/mqtt")
  expectActive("Services")
  await act(async () => { await router.navigate(1) })
  expectActive("Services")
  for (const [path, name] of [
    ["/dashboard", "Dashboard"], ["/termux/diagnostics", "Termux"], ["/termux/diagnostics/processes", "Termux"],
    ["/github", "GitHub"], ["/local-agent?tab=tasks", "Local Agent"], ["/local-agent?tab=api", "Local Agent"],
    ["/shizuku?tab=phone-settings", "Android"], ["/shizuku?tab=diagnostics", "Android"],
    ["/packages", "Termux"], ["/files", "Termux"], ["/terminal", "Termux"], ["/backups", "Termux"],
    ["/security", "Security"], ["/settings/platform", "Termux"], ["/security/network", "Security"],
    ["/hosting/new", "Add project"], ["/sites/new", "Add project"], ["/projects/new", "Add project"],
    ["/sites", "Static websites"], ["/sites/site-123", "Static websites"],
    ["/projects", "Node.js applications"], ["/projects/node-123?tab=logs", "Node.js applications"],
    ["/projects?runtime=python", "Python applications"],
    ["/projects?runtime=python&project=python-123&tab=deployment", "Python applications"],
    ["/projects/new?runtime=python", "Add project"],
    ["/hosting/new?source=github", "Add project"],
    ["/projects/backups", "Node.js applications"], ["/projects/diagnostics", "Node.js applications"],
    ["/services/cloudflare", "Services"],
  ]) {
    await act(async () => { await router.navigate(path) })
    expectActive(name)
  }
  await act(async () => { await router.navigate("/services/not-owned") })
  expect(sidebar.querySelector("a[aria-current]")).toBeNull()
  expect(sidebar.querySelector("a[data-active]")).toBeNull()
}, 45000)
