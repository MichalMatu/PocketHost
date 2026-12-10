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
    expect(screen.getByRole("button", { name: "Choose repository" })).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    fetcher.mockRestore()
  }
})
