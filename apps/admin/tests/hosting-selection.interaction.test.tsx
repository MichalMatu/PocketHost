import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { routes } from "@/config/routes"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each(["/hosting", "/services/hosting"])(
  "redirects retired Hosting overview bookmark %s to the canonical Static catalog without inventory reads",
  async path => {
    const requests = vi.fn()
    vi.stubGlobal("fetch", requests)
    const legacy = routes.find(route => route.path === path)
    expect(legacy?.element).toBeTruthy()
    render(<MemoryRouter initialEntries={[path]}><Routes>
      <Route path={path} element={legacy?.element} />
      <Route path="/sites" element={<h1>Static websites</h1>} />
    </Routes></MemoryRouter>)
    expect(await screen.findByRole("heading", { name: "Static websites" })).toBeTruthy()
    expect(requests).not.toHaveBeenCalled()
  },
)
