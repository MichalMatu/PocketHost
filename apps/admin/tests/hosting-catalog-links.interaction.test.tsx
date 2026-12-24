import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { expect, it } from "vitest"
import { HostingCatalogLinks } from "@/app/hosting/hosting-catalog-access"

it("uses native-sized sibling links for verified local and public URLs", () => {
  render(<MemoryRouter><HostingCatalogLinks name="Example" access={{ local: "http://192.168.1.2:18879/", public: "https://example.com/" }} publishingPath="/sites/example?tab=public-access" /></MemoryRouter>)
  const local = screen.getByRole("link", { name: "Example on Wi-Fi: 192.168.1.2:18879" })
  const published = screen.getByRole("link", { name: "Public: Example" })
  expect(local.getAttribute("href")).toBe("http://192.168.1.2:18879/")
  expect(published.getAttribute("href")).toBe("https://example.com/")
  for (const link of [local, published]) {
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toBe("noopener noreferrer")
    expect(link.classList.contains("h-8")).toBe(true)
  }
  expect(local.parentElement).toBe(published.parentElement)
  expect(local.parentElement?.classList.contains("min-h-10")).toBe(true)
  expect(screen.queryByRole("link", { name: "Public access settings: Example" })).toBeNull()
})

it("reserves the same row before verification and offers only explicit settings navigation", () => {
  const view = render(<MemoryRouter><HostingCatalogLinks name="Example" publishingPath="/sites/example?tab=public-access" /></MemoryRouter>)
  expect(screen.queryAllByRole("link")).toHaveLength(0)
  expect(view.container.querySelector("div[aria-hidden=true]")?.classList.contains("min-h-10")).toBe(true)
  view.rerender(<MemoryRouter><HostingCatalogLinks name="Example" access={{}} publishingPath="/sites/example?tab=public-access" /></MemoryRouter>)
  const settings = screen.getByRole("link", { name: "Public access settings: Example" })
  expect(settings.getAttribute("href")).toBe("/sites/example?tab=public-access")
  expect(settings.classList.contains("h-8")).toBe(true)
  expect(settings.parentElement?.classList.contains("min-h-10")).toBe(true)
  expect(screen.getAllByRole("link")).toHaveLength(1)
})
