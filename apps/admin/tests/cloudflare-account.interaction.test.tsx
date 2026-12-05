import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import { renderWithToast } from "./helpers/render-with-toast"
import { CloudflareAccountPanel } from "@/app/termux/cloudflare-account-panel"

const account = { id: "a".repeat(32), name: "Fixture account" }
const zone = { id: "b".repeat(32), name: "example.test" }
const inventory = { accounts: [account], account, zones: [zone], tunnels: [{ id: "tunnel", name: "Fixture tunnel" }] }
afterEach(() => vi.unstubAllGlobals())

describe("Cloudflare account", () => {
  it("reads only local status on mount and requires explicit connection test", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ configured: false, account: null, zone: null }) })
      .mockResolvedValueOnce({ ok: true, json: async () => inventory })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ configured: true, account, zone, inventory }) })
    vi.stubGlobal("fetch", fetcher)
    renderWithToast(<CloudflareAccountPanel />)
    const token = screen.getByLabelText("API Token")
    await waitFor(() => expect((token as HTMLInputElement).disabled).toBe(false))
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(token.getAttribute("type")).toBe("password")
    fireEvent.change(token, { target: { value: "fixture-token-not-a-real-credential" } })
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }))
    await screen.findByText("Fixture tunnel")
    expect(fetcher.mock.calls[1]?.[1]?.method).toBe("POST")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await screen.findByText("Configured locally")
    expect((token as HTMLInputElement).value).toBe("")
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})
