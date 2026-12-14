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
      .mockResolvedValueOnce({ ok: true, json: async () => ({ configured: true, account, zone: null, inventory }) })
    vi.stubGlobal("fetch", fetcher)
    renderWithToast(<CloudflareAccountPanel />)
    const configure = await screen.findByRole("button", { name: "Configure Cloudflare" }) as HTMLButtonElement
    await waitFor(() => expect(configure.disabled).toBe(false))
    expect(screen.queryByLabelText("API Token")).toBeNull()
    fireEvent.click(configure)
    const token = screen.getByLabelText("API Token")
    await waitFor(() => expect((token as HTMLInputElement).disabled).toBe(false))
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(token.getAttribute("type")).toBe("password")
    fireEvent.change(token, { target: { value: "fixture-token-not-a-real-credential" } })
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }))
    await screen.findByText("Fixture tunnel")
    await screen.findByText("Connection verified · not saved")
    expect(screen.getByRole("link", { name: /Create API token/ }).getAttribute("href")).toBe("https://dash.cloudflare.com/profile/api-tokens")
    expect(screen.getByRole("link", { name: /Create API token/ }).getAttribute("target")).toBe("_blank")
    expect(fetcher.mock.calls[1]?.[1]?.method).toBe("POST")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await screen.findByText("Configured locally · connection verified")
    expect(JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body)).destination).toBe("")
    expect((token as HTMLInputElement).value).toBe("")
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
  it("preserves saved configuration and distinguishes a failed explicit retest", async () => {
    const saved = { configured: true, account, zone }
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => saved })
      .mockResolvedValueOnce({ ok: true, json: async () => inventory })
      .mockResolvedValueOnce({ ok: false })
    vi.stubGlobal("fetch", fetcher)
    renderWithToast(<CloudflareAccountPanel />)
    await screen.findByText("Configured locally · connection not verified")
    expect(screen.getByText("example.test")).toBeTruthy()
    expect(fetcher).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }))
    await screen.findByText("Configured locally · connection verified")
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).content).toBe("")
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }))
    await screen.findByText("Configured locally · connection test failed")
    expect(screen.queryByText("Fixture tunnel")).toBeNull()
    expect(screen.getByText("example.test")).toBeTruthy()
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("does not claim save success on an unknown response; refresh is local only", async () => {
    const initial = { configured: false, account: null, zone: null }
    const saved = { configured: true, account, zone: null }
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => initial })
      .mockResolvedValueOnce({ ok: true, json: async () => inventory })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => saved })
    vi.stubGlobal("fetch", fetcher)
    const { rerender } = renderWithToast(<CloudflareAccountPanel refreshToken={0} />)
    const configure = await screen.findByRole("button", { name: "Configure Cloudflare" }) as HTMLButtonElement
    await waitFor(() => expect(configure.disabled).toBe(false))
    fireEvent.click(configure)
    const token = screen.getByLabelText("API Token") as HTMLInputElement
    await waitFor(() => expect(token.disabled).toBe(false))
    fireEvent.change(token, { target: { value: "fixture-token-not-a-real-credential" } })
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }))
    await screen.findByText("Connection verified · not saved")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await screen.findByText("Change unconfirmed · refresh to check")
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true)
    rerender(<CloudflareAccountPanel refreshToken={1} />)
    await screen.findByText("Configured locally · changes unverified")
    expect(fetcher.mock.calls[3]?.[1]?.method).toBe("GET")
  })
})
