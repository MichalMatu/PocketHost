import * as React from "react"
import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { navGroups } from "@/config/navigation"
import { routes } from "@/config/routes"

function Destination() {
  const location = useLocation()
  return <p>{location.pathname}</p>
}

describe("retired Host inventory compatibility", () => {
  it("removes the duplicate page from Overview and global search navigation", () => {
    expect(navGroups.find(group => group.label === "Overview")?.items.map(item => item.url)).toEqual([
      "/dashboard", "/observability",
    ])
    expect(navGroups.flatMap(group => group.items).some(item => item.url === "/host")).toBe(false)
  })

  it("redirects old Host inventory bookmarks to Packages & Software", async () => {
    const legacy = routes.find(route => route.path === "/host")
    expect(legacy?.lazy).toBeUndefined()
    expect(legacy?.element).toBeTruthy()
    render(<MemoryRouter initialEntries={["/host"]}><Routes>
      <Route path="/host" element={legacy?.element} />
      <Route path="/packages" element={<Destination />} />
    </Routes></MemoryRouter>)
    expect(await screen.findByText("/packages")).toBeTruthy()
  })
})
