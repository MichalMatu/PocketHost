import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { expect, it } from "vitest"
import { ProjectMissingRecovery } from "@/app/hosting/project-missing-recovery"

it("explains a missing project and links to the archive", () => {
  render(<MemoryRouter><ProjectMissingRecovery /></MemoryRouter>)
  expect(screen.getByRole("alert").textContent).toBe("Project not found. It may have been archived.")
  expect(screen.getByRole("link", { name: "Check Archives" }).getAttribute("href")).toBe("/archives")
})

it.each(["site", "node", "python"])("includes a valid %s project in the archive link", kind => {
  const id = kind + "-" + "a".repeat(32)
  render(<MemoryRouter><ProjectMissingRecovery projectId={id} /></MemoryRouter>)
  expect(screen.getByRole("link", { name: "Check Archives" }).getAttribute("href")).toBe("/archives?project=" + id)
})

it("does not pass through arbitrary input", () => {
  render(<MemoryRouter><ProjectMissingRecovery projectId="unknown&next=/outside" /></MemoryRouter>)
  expect(screen.getByRole("link", { name: "Check Archives" }).getAttribute("href")).toBe("/archives")
})
