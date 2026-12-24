import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { SshConnectionGuide } from "@/app/termux/ssh-connection-guide"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("shows only the chosen system, copies the right commands, and never contacts the SSH API", async () => {
  const writeText = vi.fn<(value: string) => Promise<void>>(async () => {})
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard")
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
  try {
    render(<SshConnectionGuide keyMode="shared" command="ssh -p 8023 u0_a123@192.168.0.16" />)
    expect(screen.queryByRole("button", { name: "Copy key setup command" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Set up a new computer" }))
    fireEvent.click(screen.getByRole("button", { name: "Windows" }))
    expect(screen.getByRole("button", { name: "Windows" }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.queryByText(/mkdir -p.*ssh-keygen/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Copy key setup command" }))
    await screen.findByText("Command copied.")
    expect(writeText.mock.calls[0]?.[0]).toContain("Get-Content")
    fireEvent.click(screen.getByRole("button", { name: "Linux" }))
    fireEvent.click(screen.getByRole("button", { name: "Copy key setup command" }))
    expect(writeText.mock.calls[1]?.[0]).toContain('cat "$HOME/.ssh/id_ed25519_pockethost.pub"')
    fireEvent.click(screen.getByRole("button", { name: "Copy connection with this key" }))
    expect(writeText.mock.calls[2]?.[0]).toBe('ssh -i "$HOME/.ssh/id_ed25519_pockethost" -o IdentitiesOnly=yes -p 8023 u0_a123@192.168.0.16')
    expect(screen.getByRole("button", { name: "Copy Termux command" })).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    if (previous) Object.defineProperty(navigator, "clipboard", previous)
    else Reflect.deleteProperty(navigator, "clipboard")
  }
})

it("points to the active PocketHost list and withholds an unverified connection command", () => {
  render(<SshConnectionGuide keyMode="managed" command="" />)
  fireEvent.click(screen.getByRole("button", { name: "Set up a new computer" }))
  expect(screen.getByText(/PocketHost keys are active/)).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Copy Termux command" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Copy connection with this key" })).toBeNull()
})
