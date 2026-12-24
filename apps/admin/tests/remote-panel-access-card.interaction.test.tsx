import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { RemotePanelAccessCard } from "@/app/security/remote-panel-access-card"

const zone = { id: "fixture-zone", name: "example.test" }
const props = {
  zones: [zone], zoneId: zone.id, setZoneId: () => undefined, loading: false, domainsError: null,
  disable: () => undefined,
}

it("requires a subdomain and explains mandatory remote sign-in before enabling", () => {
  const enable = vi.fn()
  function Fixture() {
    const [subdomain, setSubdomain] = useState("")
    return <RemotePanelAccessCard {...props} phase="off" subdomain={subdomain} setSubdomain={setSubdomain} enable={enable} />
  }
  render(<Fixture />)
  const button = screen.getByRole("button", { name: "Enable remote access" }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  expect(screen.getByText("Sign-in always required for remote access")).toBeTruthy()
  fireEvent.change(screen.getByLabelText("Subdomain"), { target: { value: "Panel" } })
  expect(screen.getByText("https://panel.example.test")).toBeTruthy()
  expect(button.disabled).toBe(false)
  fireEvent.click(button)
  expect(enable).toHaveBeenCalledWith({ zoneId: zone.id, subdomain: "panel" })
})

it("shows no remote link until the verified address matches the configured one", () => {
  const disable = vi.fn()
  const common = { ...props, disable, subdomain: "panel", setSubdomain: () => undefined, enable: () => undefined }
  const { rerender } = render(<RemotePanelAccessCard {...common} phase="checking" verifiedAddress="https://panel.example.test" />)
  expect(screen.queryByRole("link", { name: "Open remote panel" })).toBeNull()
  rerender(<RemotePanelAccessCard {...common} phase="available" verifiedAddress="https://other.example.test" />)
  expect(screen.getByText("Remote access not verified")).toBeTruthy()
  rerender(<RemotePanelAccessCard {...common} phase="available" verifiedAddress="https://panel.example.test" />)
  expect(screen.getByRole("link", { name: "Open remote panel" }).getAttribute("href")).toBe("https://panel.example.test")
  fireEvent.click(screen.getByRole("button", { name: "Disable remote access" }))
  expect(disable).toHaveBeenCalledOnce()
})
