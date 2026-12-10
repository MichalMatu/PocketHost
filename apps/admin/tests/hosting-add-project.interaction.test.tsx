import * as React from "react"
import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1 className="sr-only">{title}</h1>{children}</main>,
}))

import AddProjectPage from "@/app/hosting/add-project-page"

it("offers all creation types with direct links and no automatic requests", () => {
  const fetcher = vi.spyOn(globalThis, "fetch")
  try {
    render(<MemoryRouter><AddProjectPage /></MemoryRouter>)
    expect(screen.getByRole("heading", { level: 1, name: "Add project" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Add website" }).getAttribute("href")).toBe("/sites/new")
    expect(screen.getByRole("link", { name: "Add application" }).getAttribute("href")).toBe("/projects/new")
    expect(screen.getByRole("link", { name: "Add Python application" }).getAttribute("href")).toBe("/projects/new?runtime=python")
    expect(screen.getByRole("button", { name: "Choose repository" })).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    fetcher.mockRestore()
  }
})
