import * as React from "react"
import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { expect, it, vi } from "vitest"
import { navGroups } from "@/config/navigation"
import { routes } from "@/config/routes"
import { CommandSearch } from "@/components/command-search"

it("keeps product search and sidebar synchronized with every active management route", async () => {
  const active = navGroups.flatMap(group => group.items)
  const allRoutes = routes.flatMap(route => [route, ...(route.children ?? [])])
  const paths = active.map(item => item.url)
  expect(new Set(paths).size).toBe(paths.length)
  // Local Agent is a dedicated menu item; guard uniqueness and route coverage
  // instead of a brittle fixed count when legitimate product pages are added.
  expect(active.length).toBe(10)
  expect(navGroups.map(group => group.label)).toEqual(["Overview", "Hosting", "Management"])
  expect(paths).not.toContain("/agents")
  expect(allRoutes.some(route => route.path === "/agents")).toBe(true)
  for (const path of ["/settings/network", "/settings/appearance"]) {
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
    expect(allRoutes.some(route => route.path === path), path).toBe(true)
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
  expect(screen.getByText("Settings")).toBeTruthy()
  expect(screen.getByText("Android")).toBeTruthy()
  expect(screen.queryByText("Host inventory")).toBeNull()
  expect(paths).not.toContain("/host")
  expect(navGroups.find(group => group.label === "Hosting")?.items.map(item => item.url)).toEqual([
    "/hosting/new", "/sites", "/projects",
  ])
  expect(screen.getByText("Add project")).toBeTruthy()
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
