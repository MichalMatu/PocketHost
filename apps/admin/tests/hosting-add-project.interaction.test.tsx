import * as React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1 className="sr-only">{title}</h1>{children}</main>,
}))

import AddProjectPage from "@/app/hosting/add-project-page"

function LocationProbe() {
  const location = useLocation()
  return <output>{location.pathname + location.search}</output>
}

it("offers all creation types with direct links and no automatic requests", () => {
  const fetcher = vi.spyOn(globalThis, "fetch")
  try {
    render(<MemoryRouter><AddProjectPage /><LocationProbe /></MemoryRouter>)
    expect(screen.getByRole("heading", { level: 1, name: "Add project" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Add website" }).getAttribute("href")).toBe("/sites/new")
    expect(screen.getByRole("link", { name: "Add application" }).getAttribute("href")).toBe("/projects/new")
    fireEvent.click(screen.getByRole("button", { name: "Add Python application" }))
    expect(screen.getByText("/projects/new?runtime=python")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Choose repository" }).getAttribute("href")).toBe("/hosting/new?source=github")
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    fetcher.mockRestore()
  }
})

it("keeps all four entry cards in one responsive grid", () => {
  render(<MemoryRouter><AddProjectPage /></MemoryRouter>)
  const cards = ["Import from GitHub", "Static website", "Node.js application", "Python application"]
    .map(name => screen.getByRole("heading", { name }).closest('[data-slot="card"]'))
  const grid = cards[0]?.parentElement
  expect(grid).toBeTruthy()
  expect(grid?.classList.contains("md:grid-cols-2")).toBe(true)
  expect(grid?.classList.contains("md:auto-rows-fr")).toBe(true)
  expect(grid?.children.length).toBe(4)
  for (const card of cards) {
    expect(card?.parentElement).toBe(grid)
    expect(card?.querySelector('[data-slot="card-content"]')?.classList.contains("mt-auto")).toBe(true)
  }
})

it("opens a dedicated GitHub page and returns to the unchanged entry grid", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ configured: false, login: null }), { status: 200 }),
  )
  try {
    render(<MemoryRouter initialEntries={["/hosting/new"]}><AddProjectPage /><LocationProbe /></MemoryRouter>)
    expect(fetcher).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("link", { name: "Choose repository" }))
    expect(screen.getByText("/hosting/new?source=github")).toBeTruthy()
    expect(screen.getByRole("heading", { level: 1, name: "Import from GitHub" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "Static website" })).toBeNull()
    await screen.findByText("GitHub not connected")
    expect(fetcher).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("link", { name: "Add project" }))
    expect(screen.getByRole("heading", { name: "Static website" })).toBeTruthy()
    expect(screen.queryByRole("region", { name: "GitHub repository access" })).toBeNull()
  } finally {
    fetcher.mockRestore()
  }
})
