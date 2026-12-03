import * as React from "react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const theme = vi.hoisted(() => ({
  setTheme: vi.fn(),
}))

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ theme: "light", setTheme: theme.setTheme }),
}))

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, composition, title, onRefresh }: { children: React.ReactNode; composition?: string; title?: string; onRefresh?: () => void }) => <main data-composition={composition}>
    <h1 className="sr-only">{title}</h1>
    {onRefresh && <button onClick={onRefresh}>Refresh</button>}
    {children}
  </main>,
}))

import AppearanceSettings from "@/app/settings/appearance/page"
import { ModeToggle } from "@/components/mode-toggle"
import { ThemeTab } from "@/components/theme-customizer/theme-tab"

async function menu() {
  const user = userEvent.setup()
  render(
    <ModeToggle
      onCustomize={vi.fn()}
      onResetAppearance={vi.fn()}
    />
  )
  await user.click(screen.getByRole("button", { name: "Appearance settings" }))
  return { user, popup: await screen.findByRole("menu") }
}

describe("real Base UI header appearance interaction", () => {
  it("opens a rendered menu containing a correctly grouped label and all actions", async () => {
    const { popup } = await menu()
    expect(within(popup).getByText("Appearance")).toBeTruthy()
    for (const label of ["Light", "Dark", "System", "Colors & themes", "Panel layout", "Reset appearance"]) {
      expect(within(popup).getByRole("menuitem", { name: label })).toBeTruthy()
    }
  })

  for (const [label, value] of [["Light", "light"], ["Dark", "dark"], ["System", "system"]] as const) {
    it(`changes to ${label.toLowerCase()} mode via the actual dropdown`, async () => {
      const { user, popup } = await menu()
      await user.click(within(popup).getByRole("menuitem", { name: label }))
      expect(theme.setTheme).toHaveBeenCalledWith(value)
    })
  }

  it("can reopen the menu and invoke theme/layout/reset callbacks", async () => {
    const onCustomize = vi.fn()
    const onResetAppearance = vi.fn()
    const user = userEvent.setup()
    render(<ModeToggle onCustomize={onCustomize} onResetAppearance={onResetAppearance} />)
    const trigger = screen.getByRole("button", { name: "Appearance settings" })
    for (const [item, tab] of [["Colors & themes", "theme"], ["Panel layout", "layout"]] as const) {
      await user.click(trigger)
      const popup = await screen.findByRole("menu")
      await user.click(within(popup).getByRole("menuitem", { name: item }))
      expect(onCustomize).toHaveBeenCalledWith(tab)
    }
    await user.click(trigger)
    const popup = await screen.findByRole("menu")
    await user.click(within(popup).getByRole("menuitem", { name: "Reset appearance" }))
    expect(onResetAppearance).toHaveBeenCalledTimes(1)
  })

  it("retains the upstream landing quick color switch", async () => {
    render(<ModeToggle variant="ghost" />)
    fireEvent.click(screen.getByRole("button", { name: "Switch color mode" }))
    expect(theme.setTheme).toHaveBeenCalledWith("dark")
  })
})

it("selects dark mode directly from the theme customization tab", () => {
  render(
    <ThemeTab
      selectedTheme=""
      setSelectedTheme={vi.fn()}
      selectedTweakcnTheme=""
      setSelectedTweakcnTheme={vi.fn()}
      selectedRadius="0.5rem"
      setSelectedRadius={vi.fn()}
      setImportedTheme={vi.fn()}
      onImportClick={vi.fn()}
    />
  )
  theme.setTheme.mockClear()
  fireEvent.click(screen.getByRole("button", { name: "Light" }))
  expect(theme.setTheme).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Dark" }))
  expect(theme.setTheme).toHaveBeenCalledWith("dark")
})

it("uses the standard card layout and changes the local theme without a network refresh", () => {
  theme.setTheme.mockClear()
  render(<MemoryRouter><AppearanceSettings /></MemoryRouter>)
  expect(screen.getByRole("main").getAttribute("data-composition")).toBe("standard")
  expect(screen.getByRole("heading", { name: "Appearance" }).className).toBe("sr-only")
  expect(screen.getByRole("navigation", { name: "Settings sections" }).querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/settings/appearance")
  const card = screen.getByRole("region", { name: "Color theme" })
  expect(card.getAttribute("data-slot")).toBe("card")
  expect(within(card).getByRole("button", { name: "Light" }).getAttribute("aria-pressed")).toBe("true")
  expect(within(card).getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("false")
  expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull()
  fireEvent.click(within(card).getByRole("button", { name: "Dark" }))
  expect(theme.setTheme).toHaveBeenCalledWith("dark")
})
